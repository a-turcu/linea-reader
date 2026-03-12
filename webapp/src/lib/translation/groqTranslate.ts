import { normalizeQuotes } from '@/lib/alignmentUtils';
import { tokenize } from './tokenizer';
import type { TranslateParagraphResponse, GroqUsage } from '@/types/translation';

const SUPPORTED_LANG_NAMES: Record<string, string> = {
  nl: 'Dutch', it: 'Italian', de: 'German', fr: 'French', es: 'Spanish',
};

/**
 * Original prompt: prioritizes natural, idiomatic English.
 * Kept for reference / easy revert — switch SYSTEM_PROMPT below to use it.
 */
const _NATURAL_PROMPT = `You are a translator for language learning. Split the text into sentences and translate each.

Rules:
- Preserve source text exactly
- Translate naturally and idiomatically
- Keep dialogue with its attribution as one sentence
- Abbreviations (Dr., Prof., etc.) are not sentence boundaries
- Use straight quotes (' and ") in translations
- Translate faithfully including profanity and slang

Format:
1. [source] ||| [translation]
2. [source] ||| [translation]`;

/**
 * Learner-friendly prompt: translations mirror source structure and prefer
 * cognates, making it easier for learners to see how the two languages correspond.
 * Idioms are still translated as proper equivalents (not word-by-word).
 */
const SYSTEM_PROMPT = `You are a translator helping language learners read foreign texts. The reader sees the original text alongside your translation, so make it easy for them to see how the two correspond. Split the text into sentences and translate each.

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

// Accept both "1. [source] ||| [translation]" and "[source] ||| [translation]"
const LINE_PATTERN = /^(?:\d+\.\s*)?(.+?)\s*\|\|\|\s*(.+)$/;

interface ParsedSentence {
  original: string;
  translation: string;
}

/**
 * Parse the LLM's pipe-delimited response into sentence pairs.
 */
export function parseTranslationResponse(raw: string): ParsedSentence[] {
  if (!raw.trim()) return [];

  const results: ParsedSentence[] = [];
  for (const line of raw.split('\n')) {
    const match = line.match(LINE_PATTERN);
    if (match) {
      results.push({
        original: match[1].trim(),
        translation: match[2].trim(),
      });
    } else if (line.trim()) {
      console.warn('Skipped unparseable line:', line);
    }
  }
  return results;
}

/**
 * Map parsed sentences back to their source paragraphs using text matching.
 * Normalizes quotes for matching (LLM may normalize curly→straight).
 */
export function mapSentencesToParagraphs(
  sentences: ParsedSentence[],
  paragraphs: { index: number; text: string }[]
): Map<number, { sentences: Array<{ original: string; t4t: string; srcTokens: string[]; t4tTokens: string[]; t4tAlignments: null }> }> {
  // Build normalized paragraph text with ranges
  const normalizedParas = paragraphs.map(p => ({
    index: p.index,
    text: normalizeQuotes(p.text),
  }));

  const result = new Map<number, { sentences: Array<{ original: string; t4t: string; srcTokens: string[]; t4tTokens: string[]; t4tAlignments: null }> }>();
  for (const p of paragraphs) {
    result.set(p.index, { sentences: [] });
  }

  // Build combined text and paragraph ranges (matching translationService.ts logic)
  let combined = '';
  const ranges: { index: number; start: number; end: number }[] = [];
  for (let i = 0; i < normalizedParas.length; i++) {
    const start = combined.length;
    combined += normalizedParas[i].text;
    ranges.push({ index: normalizedParas[i].index, start, end: combined.length });
    if (i < normalizedParas.length - 1) combined += '\n\n';
  }

  let searchPos = 0;
  for (const sent of sentences) {
    const normalizedOriginal = normalizeQuotes(sent.original);
    const normalizedTranslation = normalizeQuotes(sent.translation);
    const pos = combined.indexOf(normalizedOriginal, searchPos);
    if (pos === -1) continue;

    searchPos = pos + normalizedOriginal.length;

    // Find containing paragraph
    for (const range of ranges) {
      if (pos >= range.start && pos < range.end) {
        result.get(range.index)!.sentences.push({
          original: normalizedOriginal,
          t4t: normalizedTranslation,
          srcTokens: tokenize(normalizedOriginal),
          t4tTokens: tokenize(normalizedTranslation),
          t4tAlignments: null,
        });
        break;
      }
    }
  }

  return result;
}

/**
 * Call Groq API to split and translate text.
 * Returns the raw response content string.
 */
const TRANSLATE_MODEL = 'llama-3.3-70b-versatile';

export async function callGroqTranslate(
  text: string,
  sourceLang: string,
  targetLang: string
): Promise<{ content: string; usage: GroqUsage }> {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    throw new Error('GROQ_API_KEY not configured');
  }

  const langName = SUPPORTED_LANG_NAMES[sourceLang] || sourceLang;
  const targetName = SUPPORTED_LANG_NAMES[targetLang] || targetLang;

  const resp = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: TRANSLATE_MODEL,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: `Translate this ${langName} to ${targetName}:\n\n${text}` },
      ],
      temperature: 0.1,
      max_completion_tokens: 8192,
    }),
  });

  if (!resp.ok) {
    const err = await resp.text();
    throw new Error(`Groq API error ${resp.status}: ${err}`);
  }

  const data = await resp.json();
  const content = data.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error('Groq API returned empty or missing content');
  }
  const usage: GroqUsage = {
    promptTokens: data.usage?.prompt_tokens ?? 0,
    completionTokens: data.usage?.completion_tokens ?? 0,
    totalTokens: data.usage?.total_tokens ?? 0,
    model: TRANSLATE_MODEL,
  };
  return { content, usage };
}

/**
 * Full translation pipeline: call Groq, parse response, map to paragraphs.
 * Returns a TranslateParagraphResponse matching the existing API format.
 */
export async function translateWithGroq(
  text: string,
  sourceLang: string,
  targetLang: string
): Promise<TranslateParagraphResponse> {
  const startTime = performance.now();

  // Split into paragraphs for mapping
  const paragraphTexts = text.split('\n\n').filter(p => p.trim());
  const paragraphs = paragraphTexts.map((text, i) => ({ index: i, text }));

  // Call Groq
  const llmStart = performance.now();
  const { content: rawResponse, usage } = await callGroqTranslate(text, sourceLang, targetLang);
  const llmMs = performance.now() - llmStart;

  // Parse response
  const parsed = parseTranslationResponse(rawResponse);
  if (parsed.length === 0) {
    throw new Error('Translation response could not be parsed');
  }

  // Map to paragraphs
  const mapped = mapSentencesToParagraphs(parsed, paragraphs);

  // Flatten into response format
  const allSentences: TranslateParagraphResponse['sentences'] = [];
  for (const para of paragraphs) {
    const paraSentences = mapped.get(para.index);
    if (paraSentences) {
      for (const s of paraSentences.sentences) {
        allSentences.push({
          original: s.original,
          t4t: s.t4t,
          src_tokens: s.srcTokens,
          t4t_tokens: s.t4tTokens,
          t4t_alignments: null,
        });
      }
    }
  }

  const totalMs = performance.now() - startTime;

  return {
    sentences: allSentences,
    timing: {
      llm_ms: Math.round(llmMs),
      alignment_ms: 0,
      sentence_split_ms: 0,
      total_ms: Math.round(totalMs),
    },
    usage,
  };
}
