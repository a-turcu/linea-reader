/**
 * Regenerates all 5 demo chain JSON files using the new L1_FIRST prompt.
 *
 * Reads sentences from demoData.ts, tokens from group JSONs,
 * calls Groq for each unique word token, writes results as chain JSON files.
 *
 * Usage: npx tsx experiments/translation-naturalness/regenerate-demo-chains.ts
 */

import { readFileSync, writeFileSync, existsSync } from 'fs';
import { resolve } from 'path';
import { callGroq } from './groq';

const WORD_RE = /^[\p{L}\p{M}''-]+$/u;

const LANG_NAMES: Record<string, string> = {
  nl: 'Dutch', it: 'Italian', fr: 'French', de: 'German', es: 'Spanish',
};

const LANG_SENTENCES: Record<string, string> = {
  nl: 'We hadden kunnen gaan lopen, maar het was een warme avond en het restaurant was niet ver.',
  it: 'Stavo correndo attraverso il grano e il sole mi batteva sulla testa come un martello.',
  fr: "On ne voit bien qu'avec le cœur, l'essentiel est invisible pour les yeux.",
  de: 'Es war einmal ein Junge, der hieß Bastian Balthasar Bux, und er war alles andere als ein Held.',
  es: 'Muchos años después, frente al pelotón de fusilamiento, el coronel Aureliano Buendía había de recordar aquella tarde remota en que su padre lo llevó a conocer el hielo.',
};

// ── Few-shot examples (same as generateChain.ts) ──

const FEW_SHOTS_NL = [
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

function fewShots(lang: string) {
  if (lang.toLowerCase() === 'nl') return FEW_SHOTS_NL;
  return [];
}

// ── Prompt (exact copy from generateChain.ts after L1_FIRST edit) ──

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

function userPrompt(word: string, sentence: string, surface?: string): string {
  const surfaceLine = surface && surface !== word ? `Surface form: ${surface}\n` : '';
  return `Word: ${word}\n${surfaceLine}Sentence: ${sentence}`;
}

// ── Parse ──

function parseLine(text: string, key: string): string {
  const re = new RegExp(`^${key}:\\s*(.+)$`, 'm');
  const m = text.match(re);
  return m ? m[1].trim() : '';
}

function parseChain(raw: string): { lemma: string; pos: string; definition: string; example: string; clozeEn: string; l1: string } {
  const lemma = parseLine(raw, 'LEMMA');
  const pos = parseLine(raw, 'POS');
  const definition = parseLine(raw, 'DEFINITION');
  const example = parseLine(raw, 'EXAMPLE');
  const clozeEn = parseLine(raw, 'CLOZE_EN');
  const l1 = parseLine(raw, 'L1');
  return { lemma, pos, definition, example, clozeEn, l1 };
}

// ── Cost calculation (same formula as production) ──

function calculateCostUsd(usage: { promptTokens: number; completionTokens: number; totalTokens: number }): number {
  const PROMPT_COST_PER_1K = 0.00015;
  const COMPLETION_COST_PER_1K = 0.0006;
  return (usage.promptTokens * PROMPT_COST_PER_1K + usage.completionTokens * COMPLETION_COST_PER_1K) / 1000;
}

// ── Main ──

async function main() {
  const chainsDir = resolve(process.cwd(), 'webapp/src/app/(landing)/components/data');

  for (const lang of ['nl', 'it', 'fr', 'de', 'es']) {
    const sentence = LANG_SENTENCES[lang];
    if (!sentence) throw new Error(`No sentence for ${lang}`);

    // Read group JSON to get tokens
    const groupPath = resolve(chainsDir, `${lang}-group.json`);
    if (!existsSync(groupPath)) throw new Error(`Group file not found: ${groupPath}`);
    const group = JSON.parse(readFileSync(groupPath, 'utf-8'));
    const tokens: { text: string; pos: string }[] = group.tokens ?? [];

    // Collect unique word tokens (filter out punctuation, deduplicate by text)
    const wordTexts = new Set<string>();
    for (const tok of tokens) {
      if (!WORD_RE.test(tok.text)) continue;
      wordTexts.add(tok.text);
    }

    console.log(`\n=== ${lang.toUpperCase()} (${LANG_NAMES[lang]}) — ${wordTexts.size} words ===`);

    const chains: Record<string, any> = {};
    let idx = 0;

    for (const word of wordTexts) {
      idx++;
      console.log(`[${idx}/${wordTexts.size}] ${word}...`);

      try {
        const startedAt = Date.now();
        const messages: { role: 'system' | 'user' | 'assistant'; content: string }[] = [
          { role: 'system', content: systemPrompt(lang) },
          ...fewShots(lang).flatMap((s) => [
            { role: 'user' as const, content: s.user },
            { role: 'assistant' as const, content: s.assistant },
          ]),
          { role: 'user', content: userPrompt(word, sentence) },
        ];
        const response = await callGroq(messages, 0.3);
        const parsed = parseChain(response.content);
        const latencyMs = Date.now() - startedAt;
        const usage = {
          promptTokens: response.usage.prompt_tokens,
          completionTokens: response.usage.completion_tokens,
          totalTokens: response.usage.total_tokens,
          model: 'openai/gpt-oss-120b',
        };
        const costUsd = calculateCostUsd(usage);

        chains[word] = {
          lemma: parsed.lemma || word.toLowerCase(),
          pos: parsed.pos || 'word',
          definition: parsed.definition,
          example: parsed.example,
          clozeEn: parsed.clozeEn,
          l1: parsed.l1 || word,
          usage,
          costUsd,
          latencyMs,
          violations: [],
          retried: false,
        };

        console.log(`  ✓ l1="${parsed.l1}"  example="${parsed.example?.slice(0, 60)}..."`);
      } catch (err) {
        console.error(`  ✗ Failed: ${err}`);
        // Save a minimal fallback so we don't break the demo
        chains[word] = {
          lemma: word.toLowerCase(),
          pos: 'word',
          definition: '',
          example: '',
          clozeEn: '',
          l1: word,
          usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0, model: '' },
          costUsd: 0,
          latencyMs: 0,
          violations: [`Generation failed: ${err}`],
          retried: false,
        };
      }

      // Small delay to avoid rate limits
      await new Promise((r) => setTimeout(r, 200));
    }

    // Write the chain file
    const outPath = resolve(chainsDir, `${lang}-chains.json`);
    writeFileSync(outPath, JSON.stringify(chains), 'utf-8');
    const total = Object.keys(chains).length;
    console.log(`\n✓ ${lang.toUpperCase()}: ${total} chains written to ${outPath}`);
  }

  console.log('\n=== All done! ===');
}

main().catch((err) => {
  console.error('Fatal:', err);
  process.exit(1);
});
