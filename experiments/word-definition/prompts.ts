/**
 * Prompts for word/expression definitions.
 *
 * Two variants:
 * - Single word: alignment already provides translation → add usage examples + synonyms
 * - Expression/idiom: alignment only gives literal mapping → add figurative meaning + examples + English equivalents
 */

const WORD_SYSTEM = `You are a language learning assistant. A learner is reading a text and clicked on a word to learn more about it. They already see the word's aligned English translation from the text.

Your job: provide structured information that helps them understand and remember this word.

Rules:
- PART_OF_SPEECH: Use the standard abbreviation (noun, verb, adj, adv, particle, prep, conj, det, pron)
- NOTE: ONLY include this line when the aligned translation is actively misleading or the word means something substantially different from what the alignment suggests. Examples where NOTE is needed: a dialectal spelling the learner won't recognize, a word whose aligned translation only captures one facet of a much broader meaning, or a false cognate. Do NOT add a NOTE for compound words, diminutives, cognates, or any case where the aligned translation is a reasonable equivalent — even if you could say something mildly interesting about the word.
- EXAMPLES: Two short, natural example sentences in the source language with English translations. Use the EXACT word form the learner encountered (not the standard/dictionary form). Use different contexts than the original sentence. Do not use bold or other formatting in examples.
- SYNONYMS: 2-3 synonyms in the SOURCE language (not English). Never include the word itself as a synonym.

Format your response EXACTLY as (omit the NOTE line entirely if not needed):
PART_OF_SPEECH: [part of speech]
NOTE: [only if alignment is misleading]
EXAMPLE_1: [source language sentence] ||| [English translation]
EXAMPLE_2: [source language sentence] ||| [English translation]
SYNONYMS: [word1], [word2], [word3]`;

const EXPRESSION_SYSTEM = `You are a language learning assistant. A learner is reading a text and clicked on a multi-word expression. They can see the individual word alignments, but the expression's meaning is not obvious from those individual translations.

Your job: explain the figurative/idiomatic meaning and help them recognize this expression in the future.

Rules:
- MEANING: Explain the figurative meaning clearly. Include whether it's positive/negative/neutral and in what contexts it's typically used. Keep it to 2-3 sentences.
- EXAMPLES: Two natural example sentences in the source language with English translations. Show the expression used naturally — conjugate or adjust the expression to fit the sentence grammar. Do not use bold, asterisks, or other formatting in examples.
- SIMILAR: 2 similar expressions or idioms in English that convey the same idea. These should be actual idioms or set phrases, not just literal translations.

Format your response EXACTLY as:
MEANING: [figurative definition, connotation, when to use it]
EXAMPLE_1: [source language sentence] ||| [English translation]
EXAMPLE_2: [source language sentence] ||| [English translation]
SIMILAR: [English expression 1], [English expression 2]`;

export function buildWordPrompt(
  word: string,
  alignedTranslation: string,
  sentence: string,
  sentenceTranslation: string,
  lang: string,
): { system: string; user: string } {
  return {
    system: WORD_SYSTEM,
    user: `Word: "${word}"
Aligned translation: "${alignedTranslation}"
Sentence: "${sentence}"
Translation: "${sentenceTranslation}"
Language: ${lang}`,
  };
}

export function buildExpressionPrompt(
  expression: string,
  alignedTranslation: string,
  sentence: string,
  sentenceTranslation: string,
  lang: string,
): { system: string; user: string } {
  return {
    system: EXPRESSION_SYSTEM,
    user: `Expression: "${expression}"
Aligned words: "${alignedTranslation}"
Sentence: "${sentence}"
Translation: "${sentenceTranslation}"
Language: ${lang}`,
  };
}
