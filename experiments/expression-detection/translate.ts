import { callGroq } from './groq';
import { tokenize } from './tokenizer';

// Same prompt as webapp/src/lib/translation/groqTranslate.ts
const TRANSLATION_SYSTEM_PROMPT = `You are a translator helping language learners read foreign texts. The reader sees the original text alongside your translation, so make it easy for them to see how the two correspond. Split the text into sentences and translate each.

Priorities (in order):
1. Accuracy — the meaning must be correct and complete
2. Structural closeness — mirror the source sentence structure where English allows it
3. Cognate preference — when two English words work equally well, pick the one closer to the source word (e.g. "restaurant" not "eatery", "reserve" not "book", "person" not "guy")
4. Natural English — the result should still read as correct, understandable English

Specific rules:
- Preserve source text exactly
- Idioms and fixed expressions: translate to their English equivalent, NOT word-by-word
- Word order: follow the source order when English grammar permits, but never produce ungrammatical English
- Keep dialogue with its attribution as one sentence
- Abbreviations (Dr., Prof., etc.) are not sentence boundaries
- Use straight quotes (' and ") in translations
- Translate faithfully including profanity and slang

Format:
1. [source] ||| [translation]
2. [source] ||| [translation]`;

const LANG_NAMES: Record<string, string> = {
  nl: 'Dutch', it: 'Italian', de: 'German', fr: 'French', es: 'Spanish',
};

const LINE_PATTERN = /^(?:\d+\.\s*)?(.+?)\s*\|\|\|\s*(.+)$/;

interface ParsedSentence {
  original: string;
  translation: string;
}

export function parseTranslationResponse(raw: string): ParsedSentence[] {
  if (!raw.trim()) return [];
  const results: ParsedSentence[] = [];
  for (const line of raw.split('\n')) {
    const match = line.match(LINE_PATTERN);
    if (match) {
      results.push({ original: match[1].trim(), translation: match[2].trim() });
    }
  }
  return results;
}

export interface TranslationResult {
  translation: string;
  translationTokens: string[];
}

/**
 * Translate a single sentence from source language to English.
 * Uses llama-3.3-70b with the same prompt as the webapp.
 */
export async function translateSentence(
  text: string,
  lang: string,
): Promise<TranslationResult> {
  const langName = LANG_NAMES[lang] || lang;
  const resp = await callGroq(
    TRANSLATION_SYSTEM_PROMPT,
    `Translate this ${langName} to English:\n\n${text}`,
    'llama-3.3-70b',
  );
  const parsed = parseTranslationResponse(resp.content);
  if (parsed.length === 0) {
    throw new Error(`Failed to parse translation: ${resp.content}`);
  }
  // Take the first parsed translation (single sentence input)
  const translation = parsed[0].translation;
  return {
    translation,
    translationTokens: tokenize(translation),
  };
}
