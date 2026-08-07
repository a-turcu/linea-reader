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
- Preserve source text exactly, even if it contains typos, OCR errors, or stray numbers — do NOT comment on errors, just translate
- Idioms and fixed expressions: translate to their English equivalent, NOT word-by-word
- Word order: follow the source order when English grammar permits, but never produce ungrammatical English
- Do not contract words (write "did not" not "didn't", "I am" not "I'm", "he will" not "he'll")
- Prefer single-word verbs over phrasal verbs (e.g. "discover" not "find out", "extinguish" not "put out", "departed" not "went away")
- Keep dialogue with its attribution as one sentence
- Abbreviations (Dr., Prof., etc.) are not sentence boundaries
- Use straight quotes (' and ") in translations
- Translate faithfully including profanity and slang
- NEVER add notes, comments, or explanations — output ONLY numbered lines

Format (you MUST use this exact format with ||| as delimiter):
1. [source sentence in original language] ||| [English translation]
2. [source sentence in original language] ||| [English translation]

Example (Spanish→English):
1. —¿Dónde estamos? —preguntó el viajero. ||| —Where are we? —asked the traveler.
2. El tren se detuvo en la estación. ||| The train stopped at the station.`;

const MAX_RETRIES = 5;
const BASE_DELAY_MS = 500;
const MAX_DELAY_MS = 16_000;

// Accept both "1. [source] ||| [translation]" and "[source] ||| [translation]"
const LINE_PATTERN = /^(?:\d+\.\s*)?(.+?)\s*\|\|\|\s*(.+)$/;

interface ParsedSentence {
  original: string;
  translation: string;
}

/**
 * Normalize a raw LLM response where `|||` may be split across lines.
 * Joins lines around `|||` so each source/translation pair is on one line.
 *
 * Handles patterns like:
 *   source\n|||\ntranslation
 *   source |||\ntranslation
 *   source\n||| translation
 */
function normalizeDelimiterLines(raw: string): string {
  const lines = raw.split('\n');
  const merged: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();

    if (trimmed === '|||') {
      // Standalone `|||` — join previous line + ||| + next line
      const prev = merged.length > 0 ? merged.pop()! : '';
      const next = i + 1 < lines.length ? lines[++i].trim() : '';
      merged.push(`${prev} ||| ${next}`);
    } else if (trimmed.endsWith('|||')) {
      // Line ends with `|||` — join with next line
      const next = i + 1 < lines.length ? lines[++i].trim() : '';
      merged.push(`${trimmed} ${next}`);
    } else if (trimmed.startsWith('|||')) {
      // Line starts with `|||` — join with previous line
      const prev = merged.length > 0 ? merged.pop()! : '';
      merged.push(`${prev} ${trimmed}`);
    } else {
      merged.push(lines[i]);
    }
  }

  return merged.join('\n');
}

/**
 * Parse the LLM's pipe-delimited response into sentence pairs.
 * Normalizes split `|||` delimiters before parsing.
 */
export function parseTranslationResponse(raw: string): ParsedSentence[] {
  if (!raw.trim()) return [];

  const normalized = normalizeDelimiterLines(raw);
  const results: ParsedSentence[] = [];
  for (const line of normalized.split('\n')) {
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
 * Strip inline page/line reference numbers commonly inserted by OCR.
 * Patterns like "5-15", "6-20" that appear between whitespace in scanned books.
 * Also collapses resulting double-spaces.
 */
function stripInlineRefs(text: string): string {
  return text.replace(/\s+\d{1,3}-\d{1,3}(?=\s|$)/g, '').replace(/  +/g, ' ');
}

/**
 * Map parsed sentences back to their source paragraphs using text matching.
 * Normalizes quotes for matching (LLM may normalize curly→straight).
 * Falls back to stripped-reference matching when exact match fails (OCR texts).
 */
export function mapSentencesToParagraphs(
  sentences: ParsedSentence[],
  paragraphs: { index: number; text: string }[]
): Map<number, { sentences: Array<{ original: string; translation: string; srcTokens: string[]; translationTokens: string[]; alignments: null }> }> {
  // Build normalized paragraph text with ranges
  const normalizedParas = paragraphs.map(p => ({
    index: p.index,
    text: normalizeQuotes(p.text),
  }));

  const result = new Map<number, { sentences: Array<{ original: string; translation: string; srcTokens: string[]; translationTokens: string[]; alignments: null }> }>();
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

  const matched = new Set<number>();
  let searchPos = 0;
  for (let i = 0; i < sentences.length; i++) {
    const sent = sentences[i];
    const normalizedOriginal = normalizeQuotes(sent.original);
    const normalizedTranslation = normalizeQuotes(sent.translation);
    const pos = combined.indexOf(normalizedOriginal, searchPos);
    if (pos === -1) continue;

    matched.add(i);
    searchPos = pos + normalizedOriginal.length;

    // Find containing paragraph
    for (const range of ranges) {
      if (pos >= range.start && pos < range.end) {
        result.get(range.index)!.sentences.push({
          original: normalizedOriginal,
          translation: normalizedTranslation,
          srcTokens: tokenize(normalizedOriginal),
          translationTokens: tokenize(normalizedTranslation),
          alignments: null,
        });
        break;
      }
    }
  }

  // Fallback: for unmatched sentences, try matching with inline references stripped.
  // OCR'd books often have page-line markers (e.g. "5-15") that the LLM may drop.
  if (matched.size < sentences.length) {
    for (let i = 0; i < sentences.length; i++) {
      if (matched.has(i)) continue;

      const sent = sentences[i];
      const normalizedOriginal = normalizeQuotes(sent.original);
      const normalizedTranslation = normalizeQuotes(sent.translation);
      const cleanedOriginal = stripInlineRefs(normalizedOriginal);

      if (!cleanedOriginal.trim()) continue;

      // Check each paragraph individually
      for (const para of normalizedParas) {
        const cleanedPara = stripInlineRefs(para.text);
        if (cleanedPara.includes(cleanedOriginal)) {
          result.get(para.index)!.sentences.push({
            original: normalizedOriginal,
            translation: normalizedTranslation,
            srcTokens: tokenize(normalizedOriginal),
            translationTokens: tokenize(normalizedTranslation),
            alignments: null,
          });
          matched.add(i);
          break;
        }
      }
    }
  }

  return result;
}

/**
 * Call Groq API to split and translate text.
 * Returns the raw response content string.
 * Retries on rate limit (429) and server errors (5xx) with exponential backoff + jitter.
 */
const TRANSLATE_MODEL = 'llama-3.3-70b-versatile';

export async function callGroqTranslate(
  text: string,
  sourceLang: string,
  targetLang: string,
  apiKeyParam?: string
): Promise<{ content: string; usage: GroqUsage }> {
  const apiKey = apiKeyParam?.trim() || process.env.GROQ_API_KEY;
  if (!apiKey) {
    throw new Error('GROQ_API_KEY not configured');
  }

  const langName = SUPPORTED_LANG_NAMES[sourceLang] || sourceLang;
  const targetName = SUPPORTED_LANG_NAMES[targetLang] || targetLang;

  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    if (attempt > 0) {
      // Exponential backoff with jitter
      const baseDelay = Math.min(BASE_DELAY_MS * Math.pow(2, attempt - 1), MAX_DELAY_MS);
      const jitter = baseDelay * 0.2 * Math.random();
      const delay = baseDelay + jitter;
      await new Promise(resolve => setTimeout(resolve, delay));
    }

    const resp = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'llama-3.3-70b-versatile',
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: `Translate this ${langName} to ${targetName}. Use the numbered format: 1. [source] ||| [translation]\n\n${text}` },
        ],
        temperature: 0.1,
        max_completion_tokens: 8192,
      }),
    });

    if (resp.ok) {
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

    const status = resp.status;
    const errBody = await resp.text().catch(() => '');

    // Retry on rate limit or server errors
    if (status === 429 || status >= 500) {
      lastError = new Error(`Groq ${status}: ${errBody.slice(0, 200)}`);
      // Parse Retry-After header if present
      const retryAfter = resp.headers.get('retry-after');
      if (retryAfter && attempt < MAX_RETRIES) {
        const retryMs = parseInt(retryAfter, 10) * 1000;
        if (!isNaN(retryMs) && retryMs > 0 && retryMs <= MAX_DELAY_MS) {
          await new Promise(resolve => setTimeout(resolve, retryMs));
        }
      }
      continue;
    }

    // Non-retryable error (4xx except 429)
    throw new Error(`Groq API error ${status}: ${errBody.slice(0, 200)}`);
  }

  throw lastError ?? new Error('Groq translation failed after retries');
}

/**
 * Detect text gaps in a paragraph not covered by any matched sentence.
 * Returns uncovered text segments that are substantial (not just whitespace/punctuation).
 */
export function findUncoveredText(
  paragraphText: string,
  matchedOriginals: string[]
): string[] {
  const normalizedPara = normalizeQuotes(paragraphText);
  const covered = new Array(normalizedPara.length).fill(false);

  let searchPos = 0;
  for (const original of matchedOriginals) {
    const normalizedOrig = normalizeQuotes(original);
    let idx = normalizedPara.indexOf(normalizedOrig, searchPos);
    let coverLength = normalizedOrig.length;

    // Fallback: try matching with inline page/line references stripped
    if (idx === -1) {
      const strippedPara = stripInlineRefs(normalizedPara);
      const strippedOrig = stripInlineRefs(normalizedOrig);
      const strippedIdx = strippedPara.indexOf(strippedOrig, 0);
      if (strippedIdx !== -1) {
        // Approximate: find the first word of the original in the paragraph
        const firstWord = normalizedOrig.split(/\s+/)[0];
        if (firstWord) {
          idx = normalizedPara.indexOf(firstWord, searchPos);
          // Paragraph may contain inline refs not in the original — add buffer
          coverLength = normalizedOrig.length + 30;
        }
      }
    }

    if (idx !== -1) {
      const coverEnd = Math.min(normalizedPara.length, idx + coverLength);
      for (let i = idx; i < coverEnd; i++) {
        covered[i] = true;
      }
      searchPos = idx + normalizedOrig.length;
    }
  }

  const gaps: string[] = [];
  let i = 0;
  while (i < normalizedPara.length) {
    if (!covered[i]) {
      const start = i;
      while (i < normalizedPara.length && !covered[i]) i++;
      const gapText = paragraphText.substring(start, i).trim();
      if (gapText.length > 3 && /\w/.test(gapText)) {
        gaps.push(gapText);
      }
    } else {
      i++;
    }
  }

  return gaps;
}

/**
 * Retry translating a single sentence/gap text.
 * Breaks immediately on throw from callGroqTranslate (which already retries 429/5xx).
 * Only retries on empty/unparseable LLM output.
 */
async function retrySentenceTranslation(
  text: string,
  sourceLang: string,
  targetLang: string,
  apiKey?: string,
): Promise<ParsedSentence | null> {
  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    if (attempt > 0) {
      const baseDelay = Math.min(BASE_DELAY_MS * Math.pow(2, attempt - 1), MAX_DELAY_MS);
      const jitter = baseDelay * 0.2 * Math.random();
      await new Promise(resolve => setTimeout(resolve, baseDelay + jitter));
    }

    try {
      const { content: raw } = await callGroqTranslate(text, sourceLang, targetLang, apiKey);
      const parsed = parseTranslationResponse(raw);
      const valid = parsed.find(s => s.translation && s.translation.trim() !== '');
      if (valid) return valid;
    } catch (error) {
      // callGroqTranslate already retried 429/5xx — don't compound retries
      console.warn(`Sentence retry failed (non-retryable):`, error);
      break;
    }
  }
  return null;
}

/**
 * Full translation pipeline: call Groq, parse response, map to paragraphs.
 * Returns a TranslateParagraphResponse matching the existing API format.
 */
export async function translateWithGroq(
  text: string,
  sourceLang: string,
  targetLang: string,
  apiKey?: string
): Promise<TranslateParagraphResponse> {
  const startTime = performance.now();

  // Split into paragraphs for mapping
  const paragraphTexts = text.split('\n\n').filter(p => p.trim());
  const paragraphs = paragraphTexts.map((text, i) => ({ index: i, text }));

  // Call Groq with retry on unparseable responses
  const llmStart = performance.now();
  let rawResponse: string;
  let usage: GroqUsage;
  let parsed: ParsedSentence[];

  const PARSE_RETRIES = 2;
  for (let attempt = 0; ; attempt++) {
    const result = await callGroqTranslate(text, sourceLang, targetLang, apiKey);
    rawResponse = result.content;
    usage = result.usage;
    parsed = parseTranslationResponse(rawResponse);

    if (parsed.length > 0) break;

    if (attempt >= PARSE_RETRIES) {
      throw new Error('Translation response could not be parsed after retries');
    }
    console.warn(`Translation parse attempt ${attempt + 1} yielded 0 sentences, retrying...`);
    const delay = BASE_DELAY_MS * Math.pow(2, attempt);
    await new Promise(resolve => setTimeout(resolve, delay));
  }

  const llmMs = performance.now() - llmStart;

  // Map to paragraphs
  const mapped = mapSentencesToParagraphs(parsed, paragraphs);

  // Validation pass: detect and retry coverage gaps
  const warnings: string[] = [];
  for (const para of paragraphs) {
    const paraData = mapped.get(para.index);
    if (!paraData) continue;

    const matchedOriginals = paraData.sentences.map(s => s.original);
    const gaps = findUncoveredText(para.text, matchedOriginals);

    for (const gap of gaps) {
      const retried = await retrySentenceTranslation(gap, sourceLang, targetLang, apiKey);
      // Validate: the retried sentence must actually be found within the gap text.
      // Also try with inline references stripped (LLM may drop OCR page-line numbers).
      const normalizedGap = normalizeQuotes(gap);
      const normalizedRetried = retried ? normalizeQuotes(retried.original) : '';
      const retriedCoversGap = retried !== null && (
        normalizedGap.includes(normalizedRetried) ||
        stripInlineRefs(normalizedGap).includes(stripInlineRefs(normalizedRetried))
      );
      if (retriedCoversGap && retried) {
        paraData.sentences.push({
          original: retried.original,
          translation: retried.translation,
          srcTokens: tokenize(retried.original),
          translationTokens: tokenize(retried.translation),
          alignments: null,
        });
      } else {
        warnings.push(`Could not translate gap: "${gap.slice(0, 60)}${gap.length > 60 ? '…' : ''}"`);
      }
    }
  }

  // Flatten into response format
  const allSentences: TranslateParagraphResponse['sentences'] = [];
  for (const para of paragraphs) {
    const paraSentences = mapped.get(para.index);
    if (paraSentences) {
      for (const s of paraSentences.sentences) {
        allSentences.push({
          original: s.original,
          translation: s.translation,
          src_tokens: s.srcTokens,
          translation_tokens: s.translationTokens,
          alignments: null,
        });
      }
    }
  }

  const totalMs = performance.now() - startTime;

  const response: TranslateParagraphResponse = {
    sentences: allSentences,
    timing: {
      llm_ms: Math.round(llmMs),
      alignment_ms: 0,
      sentence_split_ms: 0,
      total_ms: Math.round(totalMs),
    },
    usage,
  };

  if (warnings.length > 0) {
    response.warnings = warnings;
  }

  return response;
}
