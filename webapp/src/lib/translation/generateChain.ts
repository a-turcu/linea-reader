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

// Retry budget: 2 attempts with exponential backoff (500ms → 1s).
// This is an interactive word-lookup feature — the user expects an answer
// within a few seconds. More retries add latency with diminishing returns:
// if the first 2 tries fail (rate-limit or transient), the user has already
// waited ~1.5s. Additional retries would push past acceptable UX latency.
const MAX_RETRIES = 2;
const BASE_DELAY_MS = 500;
const MAX_DELAY_MS = 2_000;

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
- If a SURFACE FORM is given in the user message, USE THAT SURFACE FORM in your EXAMPLE (e.g., if surface is "zou willen weten", use that phrase in the example sentence).
- Present tense or simple past. Concrete, vivid, everyday scenarios.
- Prefer named subjects (Tom, mijn oma, de leraar) over bare pronouns when natural.
- DIFFERENT context than the source sentence. Same sense as the source.
- No idioms, no rare collocations, no formatting.

CLOZE_EN and L1 — generate these after the EXAMPLE, using the EXAMPLE as the source to translate. Follow this order:

1. First, decide L1: what is the single most natural English equivalent for this word IN THIS CONTEXT? Prefer how an English speaker would actually say it, not a dictionary-perfect match. Strongly prefer a single English word. Only use 2–3 words if no single word captures the meaning (phrasal verbs, compounds like "had breakfast").
2. Then, translate YOUR EXAMPLE sentence into natural, idiomatic English. Use the tense and word order English naturally requires. For example:
   - If the L2 uses present perfect with a past-time word ("gisteren", "hier"), use simple past in English.
   - If the L2 uses a reflexive construction ("mi sono svegliato"), translate as "I woke up" not "I have woken myself up."
   - If the L2 uses a separable verb with a particle ("belde...op"), the particle does NOT appear in the English translation — just the main verb ("called").
   - Include all English auxiliaries needed for tense (will, am going to, have, etc.).
3. Finally, replace the English word(s) for L1 with exactly one "___" in your translation. This becomes CLOZE_EN.

CLOZE_EN rules:
- 6–14 words. Single English sentence. Exactly one "___" blank.
- The translation must contain ONLY content from your EXAMPLE. Do NOT add information from the source "Sentence:" field — that is context only.
- The blank must match the L1 field exactly.
- Surrounding context should hint at meaning without being tautological.

L1 rules:
- Must match the word(s) that fill the CLOZE_EN blank.

Format your response EXACTLY as:
LEMMA: [dictionary form — infinitive for verbs, singular for nouns]
POS: [part of speech]
DEFINITION: [one short ${langName} sentence, 8–18 words]
EXAMPLE: [${langName} sentence, 6–12 words]
CLOZE_EN: [English translation of YOUR EXAMPLE with headword blanked as ___]
L1: [English equivalent for this sense]`;
}

export function userPrompt(word: string, sentence: string, surface?: string, construction?: string): string {
  const surfaceLine =
    surface && surface !== word
      ? `Surface form: ${surface}\n`
      : '';
  const constructionLine = construction
    ? `Construction: ${construction}\n`
    : '';
  return `Word: ${word}\n${surfaceLine}${constructionLine}Sentence: ${sentence}`;
}

type Shot = { user: string; assistant: string };

// Dutch few-shot examples — one per POS class (adj, v, n) — demonstrating
// the COBUILD/genus-differentia frames and "single-unknown" example sentences.
const FEW_SHOTS_NL: Shot[] = [
  {
    user: 'Word: verlaten\nSentence: Het strand was verlaten in november.',
    assistant: `LEMMA: verlaten
POS: adj.
DEFINITION: Een plek die verlaten is, is leeg en heeft geen mensen meer.
EXAMPLE: Het oude dorp was helemaal verlaten.
CLOZE_EN: The old village was completely ___.
L1: deserted`,
  },
  {
    user: 'Word: schreeuwde\nSentence: De man schreeuwde naar de hond.',
    assistant: `LEMMA: schreeuwen
POS: v.
DEFINITION: Wanneer iemand schreeuwt, maakt hij een heel hard geluid met zijn stem.
EXAMPLE: Het kind schreeuwde toen het viel.
CLOZE_EN: The child ___ when it fell down.
L1: yelled`,
  },
  {
    user: 'Word: dorp\nSentence: Hij groeide op in een klein dorp aan de rivier.',
    assistant: `LEMMA: dorp
POS: n.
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

function parseLine(text: string, key: string): string {
  const re = new RegExp(`^${key}:\\s*(.+)$`, 'm');
  const m = text.match(re);
  return m ? m[1].trim() : '';
}

function parseChain(raw: string): ChainContent {
  const lemma = parseLine(raw, 'LEMMA');
  const pos = parseLine(raw, 'POS');
  const definition = parseLine(raw, 'DEFINITION');
  const example = parseLine(raw, 'EXAMPLE') || parseLine(raw, 'EXAMPLE_1');
  const clozeEn = parseLine(raw, 'CLOZE_EN');
  const l1 = parseLine(raw, 'L1');

  if (!definition || !l1) {
    throw new Error(`Chain parse failed: missing required fields. Raw: ${raw}`);
  }

  return { lemma, pos, definition, example, clozeEn, l1 };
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
  opts?: { groupType?: string },
): string[] {
  let violations: string[] = [];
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

  // Waiver for reflexive groups - headword may not appear literally in construction
  const isReflexive = opts?.groupType === 'reflexive';
  if (isReflexive) {
    violations = violations.filter(
      (v) => !v.includes('EXAMPLE does not contain the headword'),
    );
  }

  // 5. CLOZE_EN must contain exactly one "___" marker
  const blanks = chain.clozeEn.match(/___/g);
  const blankCount = blanks ? blanks.length : 0;
  if (blankCount !== 1) {
    violations.push(
      `CLOZE_EN must contain exactly one "___" blank (found ${blankCount}).`,
    );
  }

  // 6. CLOZE_EN word count between 6 and 14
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
        body: JSON.stringify({ model, temperature: 0.3, reasoning_effort: 'low', messages }),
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
  surface?: string,
  construction?: string,
  model: string = DEFAULT_CHAIN_MODEL,
): Promise<{ chain: ChainContent; usage: GroqUsage; violations: string[]; retried: boolean }> {
  const messages: ChatMessage[] = [
    { role: 'system', content: systemPrompt(sourceLang) },
    ...fewShots(sourceLang).flatMap<ChatMessage>((s) => [
      { role: 'user', content: s.user },
      { role: 'assistant', content: s.assistant },
    ]),
    { role: 'user', content: userPrompt(word, sentence, surface, construction) },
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
