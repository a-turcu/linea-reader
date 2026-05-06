/**
 * LLM-generated progressive-reveal chain content for a clicked word.
 *
 * Single Groq call returns: definition (L2 monolingual), one example (L2),
 * an English cloze of the example, and the in-context L1 word translation.
 */

import type { GroqUsage } from '@/types/translation';
import type { ChainContent } from '@/types/chain';

const LLM_BASE = process.env.GROQ_API_URL || 'https://api.groq.com/openai/v1';
const LLM_URL = `${LLM_BASE}/chat/completions`;

export const DEFAULT_CHAIN_MODEL = 'openai/gpt-oss-120b';

const MAX_RETRIES = 5;
const BASE_DELAY_MS = 500;
const MAX_DELAY_MS = 16_000;

const LANG_NAMES: Record<string, string> = {
  nl: 'Dutch',
  it: 'Italian',
  fr: 'French',
  de: 'German',
  es: 'Spanish',
};

function systemPrompt(lang: string): string {
  const langName = LANG_NAMES[lang.toLowerCase()] ?? lang;
  return `You are a ${langName} monolingual learner's-dictionary writer for A2–B1 learners. A learner is reading a ${langName} text and clicked a word. They want to understand it WITHOUT relying on English.

Your job: produce a dictionary-quality entry in ${langName}, English only as last-resort fallback.

Use the SENTENCE the user provides as context to disambiguate the sense. Every field must reflect the sense the word carries IN THAT SENTENCE.

GLOBAL RULES
- Write only in ${langName}. Never use other scripts (no Chinese, Cyrillic, etc.).
- Never use the headword, its inflections, or its compounds in the definition or as a synonym (e.g. for "knielen", do not list "neerknielen" or "knielend").
- Use only common A2–B1 vocabulary (top ~2000 most frequent ${langName} words). The learner should be able to decode the entry from words they already know.

POS — use one of: n., v., adj., adv., prep., conj., det., pron., n. pl.

FORMS — POS-conditional morphology in ${langName}. Single line, comma-separated where multiple.
- Noun: the plural form (e.g. "knieën"). For pluralia-tantum nouns, leave empty.
- Verb: simple past — past participle, separated by " — " (e.g. "knielde — geknield").
- Adjective, adverb, and other POS: leave empty.
- Do NOT repeat the lemma. Just the inflected forms.

DEFINITION — follow the learner's-dictionary style (COBUILD / Longman / Van Dale NT2):
- Length 8–18 words. One sentence.
- Use the POS frame appropriate to the word:
  * Verb: "Als je iets X, dan ..." / "Wanneer iemand X, ..." / "Iets X betekent ..."
  * Noun: "Een [hypernym] die/dat ..."
  * Adjective: "Iets dat X is, is ..." / "Iemand die X is, ..."
- Describe; never define by a single synonym. No technical or register-marked terms (no "formeel", "gewestelijk").
- The definition must reflect the sense in the source sentence.

EXAMPLE — one short, natural ${langName} sentence using the word, following the "single-unknown" / transparency principle:
- 6–12 words. One clause, occasionally two short ones.
- Use only words EQUAL OR SIMPLER than the headword. The headword should be the only potentially unknown word in the sentence.
- Present tense or simple past. Concrete, vivid, everyday scenarios.
- Prefer named subjects (Tom, mijn oma, de leraar) over bare pronouns when natural.
- DIFFERENT context than the source sentence. Same sense as the source.
- No idioms, no rare collocations, no formatting.

CLOZE_EN — an English translation of EXAMPLE with the headword's English equivalent replaced by exactly one blank "___". Rules:
- 6–14 words. Single English sentence.
- Contains exactly ONE "___" marker (three underscores), placed where the headword's English equivalent would go.
- Surrounding context should hint at meaning without being tautological — the learner should be able to infer the missing word from the rest of the sentence.
- The word that fills the blank must equal the L1 field below (so the cloze answers itself once revealed).

L1 — the English equivalent of the headword in THIS sentence's sense. Strongly prefer a SINGLE English word. Only use a 2–3 word phrase if no single word captures the meaning (e.g. phrasal verbs, idiomatic compounds). No surrounding sentence translation. Must match the word(s) that fill the CLOZE_EN blank.

Format your response EXACTLY as:
LEMMA: [dictionary form of the word]
POS: [part of speech]
FORMS: [inflected forms per POS rules above, or empty]
DEFINITION: [one short ${langName} sentence, 8–18 words]
EXAMPLE: [${langName} sentence, 6–12 words]
CLOZE_EN: [English translation of EXAMPLE with headword blanked as ___]
L1: [English equivalent for this sense]`;
}

function userPrompt(word: string, sentence: string): string {
  return `Word: ${word}\nSentence: ${sentence}`;
}

type Shot = { user: string; assistant: string };

// Dutch few-shot examples — one per POS class (adj, v, n) — demonstrating
// the COBUILD/genus-differentia frames and "single-unknown" example sentences.
const FEW_SHOTS_NL: Shot[] = [
  {
    user: 'Word: verlaten\nSentence: Het strand was verlaten in november.',
    assistant: `LEMMA: verlaten
POS: adj.
FORMS:
DEFINITION: Een plek die verlaten is, is leeg en heeft geen mensen meer.
EXAMPLE: Het oude dorp was helemaal verlaten.
CLOZE_EN: The old village was completely ___.
L1: deserted`,
  },
  {
    user: 'Word: schreeuwde\nSentence: De man schreeuwde naar de hond.',
    assistant: `LEMMA: schreeuwen
POS: v.
FORMS: schreeuwde — geschreeuwd
DEFINITION: Wanneer iemand schreeuwt, maakt hij een heel hard geluid met zijn stem.
EXAMPLE: Het kind schreeuwde toen het viel.
CLOZE_EN: The child ___ when it fell down.
L1: shouted`,
  },
  {
    user: 'Word: dorp\nSentence: Hij groeide op in een klein dorp aan de rivier.',
    assistant: `LEMMA: dorp
POS: n.
FORMS: dorpen
DEFINITION: Een dorp is een kleine plaats op het platteland waar mensen wonen.
EXAMPLE: Het dorp heeft maar één winkel.
CLOZE_EN: The ___ has only one shop.
L1: village`,
  },
];

function fewShots(lang: string): Shot[] {
  if (lang.toLowerCase() === 'nl') return FEW_SHOTS_NL;
  return [];
}

// FORMS should only carry inflected morphology for nouns/verbs. Models sometimes
// leak the definition or the lemma itself into FORMS for adjectives/adverbs,
// which then renders as a duplicate of the definition in the card header.
function sanitizeForms(forms: string, pos: string, lemma: string, definition: string): string {
  const trimmed = forms.trim();
  if (!trimmed) return '';

  const posLower = pos.toLowerCase();
  const isNoun = posLower.startsWith('n.');
  const isVerb = posLower.startsWith('v.');
  if (!isNoun && !isVerb) return '';

  // Drop content that is just the lemma echoed back, or that mirrors the definition.
  if (trimmed.toLowerCase() === lemma.toLowerCase()) return '';
  if (definition && trimmed.toLowerCase() === definition.trim().toLowerCase()) return '';

  // FORMS is supposed to be a short morphology line. Anything sentence-shaped
  // (long, contains sentence punctuation) is a leak — discard it.
  if (/[.!?]/.test(trimmed)) return '';
  if (trimmed.split(/\s+/).length > 6) return '';

  return trimmed;
}

function parseLine(text: string, key: string): string {
  const re = new RegExp(`^${key}:\\s*(.+)$`, 'm');
  const m = text.match(re);
  return m ? m[1].trim() : '';
}

function parseChain(raw: string): ChainContent {
  const lemma = parseLine(raw, 'LEMMA');
  const pos = parseLine(raw, 'POS');
  const rawForms = parseLine(raw, 'FORMS');
  const definition = parseLine(raw, 'DEFINITION');
  const forms = sanitizeForms(rawForms, pos, lemma, definition);
  const example = parseLine(raw, 'EXAMPLE') || parseLine(raw, 'EXAMPLE_1');
  const clozeEn = parseLine(raw, 'CLOZE_EN');
  const l1 = parseLine(raw, 'L1');

  if (!definition || !l1) {
    throw new Error(`Chain parse failed: missing required fields. Raw: ${raw}`);
  }

  return { lemma, pos, forms, definition, example, clozeEn, l1 };
}

async function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

// Anything outside Latin script, numbers, punctuation, whitespace.
// Catches CJK, Cyrillic, Arabic, etc. that occasionally leak from the LLM.
const NON_LATIN_RE = /[^\p{Script=Latin}\p{N}\p{P}\p{Z}\s'`'']/u;

function lemmaStem(lemma: string): string {
  // First half (min 4 chars). For "knielen" -> "knie", "verlaten" -> "verl",
  // "dorp" -> "dorp". Loose enough to match inflections and derivations.
  const len = Math.max(4, Math.ceil(lemma.length / 2));
  return lemma.slice(0, len).toLowerCase();
}

function containsStem(text: string, stem: string): boolean {
  return text.toLowerCase().includes(stem);
}

export function validateChain(
  chain: ChainContent,
  originalWord: string,
): string[] {
  const violations: string[] = [];
  const lemma = chain.lemma || originalWord;
  const stem = lemmaStem(lemma);
  const wordLower = originalWord.toLowerCase();

  // 1. Non-Latin script anywhere
  const allText = [chain.definition, chain.example].join(' ');
  if (NON_LATIN_RE.test(allText)) {
    violations.push(
      'Some text contains non-Latin characters (e.g. Chinese, Cyrillic). Use only Latin letters.',
    );
  }

  // 2. Definition word count
  const defWordCount = chain.definition.trim().split(/\s+/).length;
  if (defWordCount < 6) {
    violations.push(
      `DEFINITION is too short (${defWordCount} words). Write a full sentence of 8–18 words.`,
    );
  }

  // 3. Definition must not contain the headword as a whole word.
  // Use word-boundary match (not stem) so compound words like "kruisbeeld"
  // can still mention "kruis" in their definition.
  const defLower = chain.definition.toLowerCase();
  const wholeWordRe = (w: string) => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\$&')}\\b`, 'i');
  if (wholeWordRe(lemma).test(defLower) || wholeWordRe(wordLower).test(defLower)) {
    violations.push(
      `DEFINITION contains the headword "${lemma}". Describe the word without using it.`,
    );
  }

  // 4. Example must contain the headword (or a near-inflection)
  if (chain.example) {
    const ex = chain.example;
    if (!containsStem(ex, stem) && !ex.toLowerCase().includes(wordLower)) {
      violations.push(
        `EXAMPLE does not contain the headword "${lemma}". The example must use the actual word.`,
      );
    }
  } else {
    violations.push('EXAMPLE is empty. Provide one short L2 sentence using the headword.');
  }

  // 5. FORMS non-empty for nouns and verbs
  const posLower = chain.pos.toLowerCase();
  const isNoun = posLower.startsWith('n.') && !posLower.includes('pl');
  const isVerb = posLower.startsWith('v.');
  if ((isNoun || isVerb) && !chain.forms.trim()) {
    violations.push(
      `FORMS is empty. For ${isNoun ? 'nouns provide the plural form' : 'verbs provide "past — past participle"'}.`,
    );
  }

  // 6. CLOZE_EN must contain exactly one "___" marker
  const blanks = chain.clozeEn.match(/___/g);
  const blankCount = blanks ? blanks.length : 0;
  if (blankCount !== 1) {
    violations.push(
      `CLOZE_EN must contain exactly one "___" blank (found ${blankCount}).`,
    );
  }

  // 7. CLOZE_EN word count between 6 and 14
  if (chain.clozeEn.trim()) {
    const clozeWordCount = chain.clozeEn.trim().split(/\s+/).length;
    if (clozeWordCount < 6 || clozeWordCount > 14) {
      violations.push(
        `CLOZE_EN word count is ${clozeWordCount}; it must be between 6 and 14 words.`,
      );
    }
  } else {
    violations.push('CLOZE_EN is empty. Provide an English translation of EXAMPLE with the headword blanked as "___".');
  }

  return violations;
}

type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string };

async function callLLM(
  apiKey: string,
  model: string,
  messages: ChatMessage[],
): Promise<{ raw: string; usage: GroqUsage }> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    try {
      const res = await fetch(LLM_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ model, temperature: 0.3, messages }),
      });

      if (res.status === 429 || res.status >= 500) {
        await sleep(Math.min(BASE_DELAY_MS * 2 ** attempt, MAX_DELAY_MS));
        continue;
      }
      if (!res.ok) {
        throw new Error(`Groq ${res.status}: ${await res.text()}`);
      }

      const json = await res.json();
      const raw: string = json.choices?.[0]?.message?.content ?? '';
      const usage: GroqUsage = {
        promptTokens: json.usage?.prompt_tokens ?? 0,
        completionTokens: json.usage?.completion_tokens ?? 0,
        totalTokens: json.usage?.total_tokens ?? 0,
        model,
      };
      return { raw, usage };
    } catch (err) {
      lastErr = err;
      await sleep(Math.min(BASE_DELAY_MS * 2 ** attempt, MAX_DELAY_MS));
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('LLM call failed');
}

function sumUsage(a: GroqUsage, b: GroqUsage): GroqUsage {
  return {
    promptTokens: a.promptTokens + b.promptTokens,
    completionTokens: a.completionTokens + b.completionTokens,
    totalTokens: a.totalTokens + b.totalTokens,
    model: a.model,
  };
}

export async function generateChain(
  apiKey: string,
  word: string,
  sentence: string,
  sourceLang: string,
  model: string = DEFAULT_CHAIN_MODEL,
): Promise<{ chain: ChainContent; usage: GroqUsage; violations: string[]; retried: boolean }> {
  const messages: ChatMessage[] = [
    { role: 'system', content: systemPrompt(sourceLang) },
    ...fewShots(sourceLang).flatMap<ChatMessage>((s) => [
      { role: 'user', content: s.user },
      { role: 'assistant', content: s.assistant },
    ]),
    { role: 'user', content: userPrompt(word, sentence) },
  ];

  const first = await callLLM(apiKey, model, messages);
  const firstChain = parseChain(first.raw);
  const firstViolations = validateChain(firstChain, word);

  if (firstViolations.length === 0) {
    return { chain: firstChain, usage: first.usage, violations: [], retried: false };
  }

  // Retry once with a corrective follow-up turn.
  const correction =
    `Your previous response broke these rules:\n` +
    firstViolations.map((v) => `- ${v}`).join('\n') +
    `\n\nGenerate a corrected response in the same exact format. Fix the violations and keep the rest.`;

  const retryMessages: ChatMessage[] = [
    ...messages,
    { role: 'assistant', content: first.raw },
    { role: 'user', content: correction },
  ];

  const second = await callLLM(apiKey, model, retryMessages);
  const secondChain = parseChain(second.raw);
  const secondViolations = validateChain(secondChain, word);
  const totalUsage = sumUsage(first.usage, second.usage);

  // If retry is also broken, return it anyway with violations surfaced.
  return {
    chain: secondChain,
    usage: totalUsage,
    violations: secondViolations,
    retried: true,
  };
}
