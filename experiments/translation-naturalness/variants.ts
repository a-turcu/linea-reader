import type { TestCase, VariantResult } from './types';
import { callGroq } from './groq';

const LANG_NAMES: Record<string, string> = {
  nl: 'Dutch', it: 'Italian', fr: 'French', de: 'German', es: 'Spanish',
};

// ── Shared few-shot examples (Dutch only, same as original) ──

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

// Trimmed few-shots for split variant (L2 content only, no CLOZE_EN/L1)
const FEW_SHOTS_NL_L2_ONLY = FEW_SHOTS_NL.map((s) => ({
  user: s.user,
  assistant: s.assistant.split('\n').filter((l) => !l.startsWith('CLOZE_EN:') && !l.startsWith('L1:')).join('\n'),
}));

function buildUserMessage(tc: TestCase): string {
  const surfaceLine = tc.surface && tc.surface !== tc.word
    ? `Surface form: ${tc.surface}\n` : '';
  const constructionLine = tc.construction
    ? `Construction: ${tc.construction}\n` : '';
  return `Word: ${tc.word}\n${surfaceLine}${constructionLine}Sentence: ${tc.sentence}`;
}

function parseLine(text: string, key: string): string {
  const re = new RegExp(`^${key}:\\s*(.+)$`, 'm');
  const m = text.match(re);
  return m ? m[1].trim() : '';
}

function parseChain(raw: string): { lemma: string; pos: string; definition: string; example: string; clozeEn: string; l1: string } {
  return {
    lemma: parseLine(raw, 'LEMMA'),
    pos: parseLine(raw, 'POS'),
    definition: parseLine(raw, 'DEFINITION'),
    example: parseLine(raw, 'EXAMPLE'),
    clozeEn: parseLine(raw, 'CLOZE_EN'),
    l1: parseLine(raw, 'L1'),
  };
}

// ═══════════════════════════════════════════════════════════
// VARIANT 1: BASELINE — exact current prompt
// ═══════════════════════════════════════════════════════════

function baselineSystemPrompt(lang: string): string {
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

CLOZE_EN — an English translation of EXAMPLE with the headword's English equivalent replaced by exactly one blank "___". Rules:
- 6–14 words. Single English sentence.
- Contains exactly ONE "___" marker (three underscores), placed where the headword's English equivalent would go.
- MATCH THE TENSE/FORM of the Dutch surface form in your English translation. If surface is "zou willen weten" (future), use English future "would ___". If surface is "heeft gelezen" (perfect), use English perfect "has ___".
- Surrounding context should hint at meaning without being tautological — the learner should be able to infer the missing word from the rest of the sentence.
- The word that fills the blank must equal the L1 field below (so the cloze answers itself once revealed).
- If a SURFACE FORM is given in the user message (e.g., "had gewaarschuwd"), the headword is a multi-token construction. Treat the entire SURFACE as one unit: blank the complete English translation of that multi-token group with a single "___" (do NOT leave auxiliaries or particles visible).

L1 — the English word that fits NATURALLY into the CLOZE_EN sentence. Prioritize how the word SOUNDS in English context over dictionary-perfect precision. Prefer common, natural English words that native speakers would actually use in conversation. Strongly prefer a SINGLE English word. Only use a 2–3 word phrase if no single word captures the meaning (e.g. phrasal verbs, idiomatic compounds). No surrounding sentence translation. Must match the word(s) that fill the CLOZE_EN blank.

Format your response EXACTLY as:
LEMMA: [dictionary form of the word — infinitive for verbs, singular for nouns]
POS: [part of speech]
DEFINITION: [one short ${langName} sentence, 8–18 words]
EXAMPLE: [${langName} sentence, 6–12 words]
CLOZE_EN: [English translation of EXAMPLE with headword blanked as ___]
L1: [English equivalent for this sense]`;
}

// ═══════════════════════════════════════════════════════════
// VARIANT 2: SPLIT — two-stage: L2 content first, then translate
// ═══════════════════════════════════════════════════════════

function splitL2SystemPrompt(lang: string): string {
  const langName = LANG_NAMES[lang.toLowerCase()] ?? lang;
  return `You are a ${langName} monolingual learner's-dictionary writer for A2–B1 learners.

Generate LEMMA, POS, DEFINITION, and EXAMPLE only. Do NOT generate CLOZE_EN or L1.

RULES
- Write only in ${langName}. Never use other scripts.
- Never use the headword or its inflections in the definition.
- Use only A2–B1 vocabulary (top ~2000 most frequent ${langName} words).

DEFINITION — 8–18 words, learner's-dictionary style (COBUILD/Longman).
EXAMPLE — 6–12 words, simple vocabulary, uses the headword in the given SURFACE form if provided.

Example format for Dutch word "lopen":
LEMMA: lopen
POS: v.
DEFINITION: Wanneer iemand loopt, beweegt hij zich te voet van de ene plaats naar de andere.
EXAMPLE: De kinderen lopen elke dag naar school.

Format:
LEMMA: [dictionary form]
POS: [n./v./adj./adv./prep./conj./det./pron./n. pl.]
DEFINITION: [one short ${langName} sentence]
EXAMPLE: [${langName} sentence]`;
}

function splitTranslateSystemPrompt(): string {
  return `You are a translator for language learners. Given an L2 example sentence, produce:
1. CLOZE_EN — a natural, idiomatic English translation of the example sentence with the target word replaced by exactly one blank "___"
2. L1 — the single English word (or short phrase) that fills the blank

CRITICAL RULES FOR NATURAL TRANSLATION:
- Translate into NATURAL, idiomatic English that a native speaker would say. Do NOT mirror the L2 sentence structure or tense if English would say it differently.
- If the L2 uses present perfect with a specific past time ("I have eaten yesterday"), use simple past in English ("I ate ___ yesterday").
- If the L2 uses a reflexive construction ("I woke myself up"), translate naturally ("I ___ up").
- If the L2 uses separable verbs with particles ("called...up"), omit the particle if English doesn't need it ("She ___ her mother").
- If the L2 uses future tense, use natural English forms ("will ___", "am going to ___", or "___" depending on context).
- The blank must represent only the core L1 equivalent word(s), not auxiliary verbs or particles.
- If a SURFACE FORM is a multi-token construction, you may blank just the main verb or the whole construction — whichever produces a more natural English sentence.
- The CLOZE_EN sentence must be 6–14 words.
- The L1 must match what fills the blank.

Format:
CLOZE_EN: [natural English translation with one ___ blank]
L1: [English word(s) filling the blank]`;
}

// ═══════════════════════════════════════════════════════════
// VARIANT 3: RELAXED — single prompt, relaxed tense/form rule
// ═══════════════════════════════════════════════════════════

function relaxedSystemPrompt(lang: string): string {
  const langName = LANG_NAMES[lang.toLowerCase()] ?? lang;
  return `You are a ${langName} monolingual learner's-dictionary writer for A2–B1 learners.

Generate LEMMA, POS, DEFINITION, EXAMPLE, CLOZE_EN, and L1.

GLOBAL RULES
- Write only in ${langName}. Never use other scripts.
- Never use the headword or its inflections in the definition.
- Use only A2–B1 vocabulary (top ~2000 most frequent ${langName} words).

DEFINITION — 8–18 words, learner's-dictionary style (COBUILD/Longman).
EXAMPLE — 6–12 words, simple vocabulary. Use the SURFACE form if given.

CLOZE_EN — natural English translation of EXAMPLE with one "___" blank where the L1 word goes. Rules:
- 6–14 words. Exactly one "___".
- TRANSLATE NATURALLY, not literally. If English uses a different tense or structure, use the English way.
- The word that fills the blank must equal the L1 field.
- For multi-token surface forms, blank the natural English equivalent (may be 1–3 words).

L1 — the most natural English word for this context. Single word preferred. Must match the blank.

Format:
LEMMA: [dictionary form]
POS: [n./v./adj./adv./prep./conj./det./pron./n. pl.]
DEFINITION: [one short ${langName} sentence]
EXAMPLE: [${langName} sentence]
CLOZE_EN: [English translation with one ___]
L1: [English word(s)]`;
}

// ═══════════════════════════════════════════════════════════
// VARIANT 4: SHORT — minimal system prompt
// ═══════════════════════════════════════════════════════════

function shortSystemPrompt(lang: string): string {
  const langName = LANG_NAMES[lang.toLowerCase()] ?? lang;
  return `You write learner's dictionary entries in ${langName}.

Generate these fields:
LEMMA — dictionary form
POS — n./v./adj./adv./etc.
DEFINITION — one ${langName} sentence (8-18 words), learner dictionary style, don't use the headword in it
EXAMPLE — one ${langName} sentence (6-12 words) using the word in the given surface form if any
CLOZE_EN — natural English translation of EXAMPLE with the target word blanked as exactly one "___"
L1 — the English word(s) that fill the blank

Rules for CLOZE_EN:
- Write NATURAL English, not literal translation
- 6-14 words, one sentence
- Exactly one "___" blank
- For multi-word constructions, blank the core meaning, not auxiliaries

Format each field on its own line with the label.`;
}

// ═══════════════════════════════════════════════════════════
// VARIANT 5: L1_FIRST — decide L1 first, then build CLOZE_EN around it
// ═══════════════════════════════════════════════════════════

function l1FirstSystemPrompt(lang: string): string {
  const langName = LANG_NAMES[lang.toLowerCase()] ?? lang;
  return `You are a ${langName} learner's-dictionary writer for A2–B1 learners.

Generate exactly these fields in this order:

STEP 1 — LEMMA, POS, DEFINITION, EXAMPLE (all in ${langName})
STEP 2 — L1 (English), then CLOZE_EN (English translation of your EXAMPLE with a blank)

RULES for STEP 1:
- Write only in ${langName}. Never use other scripts.
- Never use the headword or its inflections in the definition.
- Use only common A2–B1 vocabulary (top ~2000 most frequent ${langName} words).
- DEFINITION: 8–18 words, learner's-dictionary style (COBUILD / Longman).
- EXAMPLE: 6–12 words, one short sentence using the word in the given SURFACE form if provided. The word should be the only potentially unknown word in the sentence.

RULES for STEP 2 (do these in order):
1. First, decide L1: what is the single most natural English equivalent for this word IN THIS CONTEXT? Prefer how an English speaker would actually say it, not a dictionary-perfect match.
2. Then, translate YOUR EXAMPLE sentence (from Step 1) into natural, idiomatic English. Do NOT translate literally — use the tense and word order English naturally requires. For example:
   - If the L2 uses present perfect with a past-time word ("gisteren", "hier"), use simple past in English.
   - If the L2 uses a reflexive construction ("mi sono svegliato"), translate as "I woke up" not "I have woken myself up."
   - If the L2 uses a separable verb with a particle ("belde...op"), the particle does NOT appear in the English translation — just use the main verb ("called").
3. Finally, replace the English word(s) for L1 with exactly one "___" in your translation. This becomes CLOZE_EN.

CRITICAL — CLOZE_EN must be a translation of ONLY your EXAMPLE sentence:
- Do NOT add any information that comes from the source "Sentence:" field but not from your EXAMPLE. The user message's Sentence is for context only — your CLOZE_EN must translate only your own EXAMPLE.
- Your CLOZE_EN must be a complete, grammatical English sentence. Include all necessary English auxiliaries for tense (will, am going to, have, etc.). Never drop auxiliary verbs that English requires.
- The ___ blank replaces only the core L1 word(s). Keep all auxiliaries, articles, and prepositions visible around the blank.
- Separable verb particles in the L2 (like "op" in "opbellen") must NOT appear in the English translation. English does not have separable verbs — translate them as a single English verb.

CLOZE_EN rules:
- 6–14 words. Exactly one "___" blank.
- The blank must match the L1 field exactly (so the cloze answers itself once revealed).
- Surrounding context should hint at the missing word.

L1 rules:
- Prefer a single English word. Only use 2–3 words if no single word captures the meaning (phrasal verbs, compounds).
- Must match the word(s) removed from CLOZE_EN.

Format your response as:
LEMMA: [dictionary form]
POS: [n./v./adj./adv./prep./conj./det./pron./n. pl.]
DEFINITION: [one short ${langName} sentence]
EXAMPLE: [${langName} sentence]
CLOZE_EN: [natural English translation of your EXAMPLE with one ___]
L1: [English word(s)]`;
}

// ═══════════════════════════════════════════════════════════
// Runner
// ═══════════════════════════════════════════════════════════

async function runVariant(
  tc: TestCase,
  systemPrompt: string,
  isSplit: boolean,
): Promise<VariantResult> {
  const langName = LANG_NAMES[tc.sourceLang.toLowerCase()] ?? tc.sourceLang;

  if (isSplit) {
    // Stage 1: L2 content (use trimmed few-shots without CLOZE_EN/L1)
    const l2Messages = [
      { role: 'system' as const, content: systemPrompt },
      ...(tc.sourceLang === 'nl'
        ? FEW_SHOTS_NL_L2_ONLY.flatMap((s) => [
          { role: 'user' as const, content: s.user },
          { role: 'assistant' as const, content: s.assistant },
        ])
        : []),
      { role: 'user' as const, content: buildUserMessage(tc) },
    ];
    const l2Response = await callGroq(l2Messages);

    // Parse L2 content
    const l2 = parseChain(l2Response.content);
    if (!l2.example) {
      return {
        variant: 'SPLIT (two-stage)',
        ...l2,
        raw: l2Response.content,
        usage: {
          promptTokens: l2Response.usage.prompt_tokens,
          completionTokens: l2Response.usage.completion_tokens,
          totalTokens: l2Response.usage.total_tokens,
        },
        issues: ['Stage 1 failed to produce EXAMPLE'],
      };
    }

    // Stage 2: translate EXAMPLE to CLOZE_EN + L1
    const translatePrompt = `Translate this ${langName} example sentence into natural English and create a cloze:

Example sentence: ${l2.example}
Target word: ${tc.word}${tc.surface ? ` (surface: ${tc.surface})` : ''}

CLOZE_EN:
L1:`;

    const t2Messages = [
      { role: 'system' as const, content: splitTranslateSystemPrompt() },
      { role: 'user' as const, content: translatePrompt },
    ];
    const t2Response = await callGroq(t2Messages);

    const t2Parsed = parseChain(`LEMMA: ${l2.lemma}\nPOS: ${l2.pos}\nDEFINITION: ${l2.definition}\nEXAMPLE: ${l2.example}\n${t2Response.content}`);

    return {
      variant: 'SPLIT (two-stage)',
      ...t2Parsed,
      raw: `--- Stage 1 ---\n${l2Response.content}\n\n--- Stage 2 ---\n${t2Response.content}`,
      usage: {
        promptTokens: l2Response.usage.prompt_tokens + t2Response.usage.prompt_tokens,
        completionTokens: l2Response.usage.completion_tokens + t2Response.usage.completion_tokens,
        totalTokens: l2Response.usage.total_tokens + t2Response.usage.total_tokens,
      },
      issues: [],
    };
  }

  // Single-stage variant
  const fewShots = tc.sourceLang === 'nl' ? FEW_SHOTS_NL.flatMap((s) => [
    { role: 'user' as const, content: s.user },
    { role: 'assistant' as const, content: s.assistant },
  ]) : [];

  const messages = [
    { role: 'system' as const, content: systemPrompt },
    ...fewShots,
    { role: 'user' as const, content: buildUserMessage(tc) },
  ];

  const response = await callGroq(messages);
  const parsed = parseChain(response.content);

  return {
    variant: getVariantLabel(systemPrompt),
    ...parsed,
    raw: response.content,
    usage: {
      promptTokens: response.usage.prompt_tokens,
      completionTokens: response.usage.completion_tokens,
      totalTokens: response.usage.total_tokens,
    },
    issues: [],
  };
}

function getVariantLabel(prompt: string): string {
  if (prompt.includes('MATCH THE TENSE/FORM')) return 'BASELINE (current)';
  if (prompt.includes('Translate this L2 example sentence')) return 'SPLIT (two-stage)';
  if (prompt.includes('TRANSLATE NATURALLY, not literally')) return 'RELAXED (no tense match)';
  if (prompt.includes('Write NATURAL English, not literal translation')) return 'SHORT (minimal)';
  if (prompt.includes('Generate L1 and CLOZE_EN in this order')) return 'L1_FIRST';
  return 'UNKNOWN';
}

// ═══════════════════════════════════════════════════════════
// Public API
// ═══════════════════════════════════════════════════════════

export async function runBaseline(tc: TestCase): Promise<VariantResult> {
  return runVariant(tc, baselineSystemPrompt(tc.sourceLang), false);
}

export async function runSplit(tc: TestCase): Promise<VariantResult> {
  // Use the L2 system prompt for stage 1
  return runVariant(tc, splitL2SystemPrompt(tc.sourceLang), true);
}

export async function runRelaxed(tc: TestCase): Promise<VariantResult> {
  return runVariant(tc, relaxedSystemPrompt(tc.sourceLang), false);
}

export async function runShort(tc: TestCase): Promise<VariantResult> {
  return runVariant(tc, shortSystemPrompt(tc.sourceLang), false);
}

export async function runL1First(tc: TestCase): Promise<VariantResult> {
  return runVariant(tc, l1FirstSystemPrompt(tc.sourceLang), false);
}
