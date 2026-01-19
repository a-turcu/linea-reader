/**
 * Translation Service - API client for the server
 *
 * Uses single Groq LLM call (triplet translation) for both T4T and W4W translations.
 * No longer uses two-phase progressive loading (Azure fast → Groq full).
 */

import type {
  TranslateParagraphRequest,
  TranslateParagraphResponse,
  SplitSentencesRequest,
  SplitSentencesResponse,
  ParagraphTranslation,
  SentenceTranslation,
  TimingInfo
} from '@/types/translation';
import type { ElementType } from '@/types/book';
import { convertSimAlignToGroups } from '@/lib/alignmentUtils';

// Input type for translatePage with optional element type
export interface TranslateInput {
  index: number;
  text: string;
  elementType?: ElementType;
}

const API_BASE = 'http://localhost:8000';

/**
 * Translate a paragraph using the server's /translate-paragraph endpoint.
 * Uses single Groq LLM call for both T4T and W4W translations (triplet translation).
 */
export async function translateParagraph(
  text: string,
  sourceLang: string,
  targetLang: string
): Promise<ParagraphTranslation> {
  const request: TranslateParagraphRequest = {
    text,
    source_lang: sourceLang,
    target_lang: targetLang
  };

  const response = await fetch(`${API_BASE}/translate-paragraph`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(request)
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Translation failed: ${error}`);
  }

  const data: TranslateParagraphResponse = await response.json();

  // Convert raw response to our internal format with alignment groups
  const sentences: SentenceTranslation[] = data.sentences.map(s => ({
    original: s.original,
    azure: s.azure,
    groq: s.groq,
    srcTokens: s.src_tokens,
    azureTokens: s.azure_tokens,
    groqTokens: s.groq_tokens,
    azureAlignments: convertSimAlignToGroups(s.azure_alignments, s.src_tokens, s.azure_tokens),
    groqAlignments: convertSimAlignToGroups(s.groq_alignments, s.src_tokens, s.groq_tokens)
  }));

  // Include timing info if available
  const result: ParagraphTranslation = {
    sentences,
    translatedAt: Date.now()
  };

  if (data.timing) {
    result.timing = data.timing;
    console.log(`[Timing] LLM: ${data.timing.llm_ms}ms | Align: ${data.timing.alignment_ms}ms | Total: ${data.timing.total_ms}ms`);
  }

  return result;
}

/**
 * Split text into sentences using the server's /split-sentences endpoint
 */
export async function splitSentences(
  text: string,
  language: string
): Promise<string[]> {
  const request: SplitSentencesRequest = {
    text,
    language
  };

  const response = await fetch(`${API_BASE}/split-sentences`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(request)
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Sentence splitting failed: ${error}`);
  }

  const data: SplitSentencesResponse = await response.json();
  return data.sentences;
}

/**
 * Check server health
 */
export async function checkServerHealth(): Promise<{
  status: string;
  model_loaded: boolean;
  azure_configured: boolean;
  groq_configured: boolean;
}> {
  const response = await fetch(`${API_BASE}/health`);
  if (!response.ok) {
    throw new Error('Server health check failed');
  }
  return response.json();
}

/**
 * Translate paragraph with simple fallback (Azure only)
 * Used when Groq/alignment is not needed
 */
export async function translateSimple(
  text: string,
  sourceLang: string,
  targetLang: string
): Promise<string> {
  const response = await fetch(`${API_BASE}/translate/azure`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      text,
      source_lang: sourceLang,
      target_lang: targetLang
    })
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Translation failed: ${error}`);
  }

  const data = await response.json();
  return data.translated;
}

const MAX_WORDS = 2600;

/**
 * Count words in text
 */
function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(w => w.length > 0).length;
}

/**
 * Progressive translation callback type
 */
export type ProgressiveCallback = (
  results: Map<number, ParagraphTranslation>,
  isComplete: boolean
) => void;

/**
 * Translate multiple paragraphs using single Groq LLM call (triplet translation).
 * Returns both T4T and W4W translations in one request.
 *
 * @param paragraphs Array of paragraph texts with optional element type
 * @param sourceLang Source language code
 * @param targetLang Target language code
 * @param onProgress Callback for results (called once with isComplete=true)
 * @returns Complete translation results
 */
export async function translatePageProgressive(
  paragraphs: TranslateInput[],
  sourceLang: string,
  targetLang: string,
  onProgress: ProgressiveCallback
): Promise<Map<number, ParagraphTranslation>> {
  if (paragraphs.length === 0) {
    onProgress(new Map(), true);
    return new Map();
  }

  // Collect paragraphs up to word limit
  let totalWords = 0;
  const includedParagraphs: TranslateInput[] = [];

  for (const para of paragraphs) {
    const wordCount = countWords(para.text);
    if (totalWords + wordCount > MAX_WORDS && includedParagraphs.length > 0) {
      break;
    }
    includedParagraphs.push(para);
    totalWords += wordCount;
  }

  // Build combined text (no trailing separator)
  let combinedText = '';
  for (let i = 0; i < includedParagraphs.length; i++) {
    combinedText += includedParagraphs[i].text;
    if (i < includedParagraphs.length - 1) {
      combinedText += '\n\n';
    }
  }

  // Single call for both T4T and W4W (triplet translation)
  const fullResult = await translateParagraph(combinedText, sourceLang, targetLang);
  const fullResults = matchSentencesToParagraphs(fullResult, includedParagraphs, combinedText);

  // Notify with complete results
  onProgress(fullResults, true);
  return fullResults;
}

/**
 * Helper to match sentences back to paragraphs
 */
function matchSentencesToParagraphs(
  translation: ParagraphTranslation,
  paragraphs: TranslateInput[],
  combinedText: string
): Map<number, ParagraphTranslation> {
  const results = new Map<number, ParagraphTranslation>();

  // Build paragraph ranges
  const paragraphRanges: { index: number; start: number; end: number }[] = [];
  let pos = 0;
  for (const para of paragraphs) {
    const start = pos;
    pos += para.text.length;
    const end = pos;
    paragraphRanges.push({ index: para.index, start, end });
    pos += 2; // "\n\n" separator
  }

  // Initialize empty arrays
  const paragraphSentences = new Map<number, SentenceTranslation[]>();
  for (const para of paragraphs) {
    paragraphSentences.set(para.index, []);
  }

  // Match sentences to paragraphs
  let searchPos = 0;
  for (const sentence of translation.sentences) {
    let sentencePos = combinedText.indexOf(sentence.original, searchPos);

    if (sentencePos === -1) {
      const lowerCombined = combinedText.toLowerCase();
      const lowerSentence = sentence.original.toLowerCase();
      sentencePos = lowerCombined.indexOf(lowerSentence, searchPos);

      if (sentencePos === -1) {
        sentencePos = combinedText.indexOf(sentence.original);
        if (sentencePos === -1) {
          sentencePos = lowerCombined.indexOf(lowerSentence);
        }
      }
    }

    if (sentencePos === -1) continue;

    searchPos = sentencePos + sentence.original.length;

    for (const range of paragraphRanges) {
      if (sentencePos >= range.start && sentencePos < range.end) {
        paragraphSentences.get(range.index)!.push(sentence);
        break;
      }
    }
  }

  // Build results
  for (const [paraIndex, sentences] of paragraphSentences) {
    if (sentences.length > 0) {
      results.set(paraIndex, {
        sentences,
        translatedAt: Date.now(),
        isPartial: translation.isPartial
      });
    }
  }

  return results;
}

/**
 * Translate multiple paragraphs at once (whole page batch translation)
 *
 * Pipeline:
 * 1. Collect paragraphs up to MAX_WORDS limit
 * 2. Join with newlines and send as single request
 * 3. Server uses spaCy to split sentences, translates via Azure+Groq
 * 4. Match returned sentences back to original paragraphs
 *
 * Handles element types (headings, paragraphs, etc.) - headings are
 * translated as single sentences without needing special handling.
 *
 * @param paragraphs Array of paragraph texts with optional element type
 * @param sourceLang Source language code
 * @param targetLang Target language code
 * @returns Map of paragraph index -> ParagraphTranslation
 */
export async function translatePage(
  paragraphs: TranslateInput[],
  sourceLang: string,
  targetLang: string
): Promise<Map<number, ParagraphTranslation>> {
  const results = new Map<number, ParagraphTranslation>();

  if (paragraphs.length === 0) return results;

  // Log element types for debugging
  const headingCount = paragraphs.filter(p => p.elementType === 'heading').length;
  if (headingCount > 0) {
    console.log(`[Translation] Processing ${paragraphs.length} items (${headingCount} headings)`);
  }

  // Collect paragraphs up to word limit
  let totalWords = 0;
  const includedParagraphs: TranslateInput[] = [];

  for (const para of paragraphs) {
    const wordCount = countWords(para.text);
    if (totalWords + wordCount > MAX_WORDS && includedParagraphs.length > 0) {
      break; // Stop adding paragraphs if we'd exceed limit
    }
    includedParagraphs.push(para);
    totalWords += wordCount;
  }

  // Build combined text and track paragraph boundaries
  const paragraphRanges: { index: number; start: number; end: number }[] = [];
  let combinedText = '';

  for (let i = 0; i < includedParagraphs.length; i++) {
    const para = includedParagraphs[i];
    const start = combinedText.length;
    combinedText += para.text;
    const end = combinedText.length;
    paragraphRanges.push({ index: para.index, start, end });
    // Add separator between paragraphs (not after last one)
    if (i < includedParagraphs.length - 1) {
      combinedText += '\n\n';
    }
  }

  // Call the server's translate-paragraph endpoint
  const translation = await translateParagraph(combinedText, sourceLang, targetLang);

  // Match sentences to paragraphs using positional matching
  // Find where each sentence.original appears in combinedText and assign to correct paragraph
  const paragraphSentences = new Map<number, SentenceTranslation[]>();

  // Initialize empty arrays for each paragraph
  for (const para of includedParagraphs) {
    paragraphSentences.set(para.index, []);
  }

  // Normalize quotes: convert all quote types to straight ASCII, then strip from ends
  // This creates a "core" text for matching purposes
  const getMatchableCore = (text: string): string => {
    return text
      // First normalize all quotes to ASCII
      .replace(/[\u2018\u2019\u201A\u201B\u2032\u2035\u0060]/g, "'")
      .replace(/[\u201C\u201D\u201E\u201F\u00AB\u00BB]/g, '"')
      // Then strip all quotes from start and end for matching
      .replace(/^['"]+/, '')
      .replace(/['"]+$/, '');
  };

  // All quote characters for detection
  const allSingleQuotes = new Set(["'", "'", "'", "\u201A", "\u201B", "`", "\u2032", "\u2035"]);
  const allDoubleQuotes = new Set(['"', '"', '"', '«', '»', "\u201E", "\u201F"]);

  // Modernize quotes in text, converting to curly style (' ' or " ")
  const modernizeQuotes = (text: string): string => {
    let result = '';

    for (let i = 0; i < text.length; i++) {
      const char = text[i];
      const prevChar = i > 0 ? text[i - 1] : '';
      const nextChar = i < text.length - 1 ? text[i + 1] : '';

      if (allSingleQuotes.has(char)) {
        // Determine if opening or closing based on context
        const isWordBoundaryBefore = i === 0 || /[\s(\[{]/.test(prevChar);
        const isWordBoundaryAfter = i === text.length - 1 || /[\s)\]}.!?,;:]/.test(nextChar);

        if (isWordBoundaryBefore && !isWordBoundaryAfter) {
          result += '\u2018'; // ' opening
        } else {
          result += '\u2019'; // ' closing/apostrophe
        }
      } else if (allDoubleQuotes.has(char)) {
        const isWordBoundaryBefore = i === 0 || /[\s(\[{]/.test(prevChar);
        const isWordBoundaryAfter = i === text.length - 1 || /[\s)\]}.!?,;:]/.test(nextChar);

        if (isWordBoundaryBefore && !isWordBoundaryAfter) {
          result += '\u201C'; // " opening
        } else {
          result += '\u201D'; // " closing
        }
      } else {
        result += char;
      }
    }

    return result;
  };

  // Ensure translation has matching quotes to original
  const matchQuoteStyle = (original: string, translation: string): string => {
    const origStart = original[0];
    const origEnd = original[original.length - 1];
    const transStart = translation[0];
    const transEnd = translation[translation.length - 1];

    let result = translation;

    // Check if original starts with a quote
    const origStartsWithSingle = allSingleQuotes.has(origStart);
    const origStartsWithDouble = allDoubleQuotes.has(origStart);
    const origEndsWithSingle = allSingleQuotes.has(origEnd);
    const origEndsWithDouble = allDoubleQuotes.has(origEnd);

    // Add opening quote if original has one but translation doesn't
    if (origStartsWithSingle && !allSingleQuotes.has(transStart)) {
      result = '\u2018' + result; // '
    } else if (origStartsWithDouble && !allDoubleQuotes.has(transStart)) {
      result = '\u201C' + result; // "
    }

    // Add closing quote if original has one but translation doesn't
    const newEnd = result[result.length - 1];
    if (origEndsWithSingle && !allSingleQuotes.has(newEnd)) {
      result = result + '\u2019'; // '
    } else if (origEndsWithDouble && !allDoubleQuotes.has(newEnd)) {
      result = result + '\u201D'; // "
    }

    // If translation has wrong quote type, fix it
    const resultStart = result[0];
    const resultEnd = result[result.length - 1];

    if (origStartsWithSingle && allDoubleQuotes.has(resultStart)) {
      result = '\u2018' + result.substring(1);
    } else if (origStartsWithDouble && allSingleQuotes.has(resultStart)) {
      result = '\u201C' + result.substring(1);
    }

    if (origEndsWithSingle && allDoubleQuotes.has(resultEnd)) {
      result = result.substring(0, result.length - 1) + '\u2019';
    } else if (origEndsWithDouble && allSingleQuotes.has(resultEnd)) {
      result = result.substring(0, result.length - 1) + '\u201D';
    }

    return result;
  };

  // Pre-compute matchable version of combined text
  const normalizedCombined = combinedText
    .replace(/[\u2018\u2019\u201A\u201B\u2032\u2035\u0060]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F\u00AB\u00BB]/g, '"');

  // Track search position to match sentences in order (prevents earlier occurrences
  // from stealing matches meant for later sentences)
  let searchPos = 0;

  for (const sentence of translation.sentences) {
    // Get the core text for matching (quotes normalized and stripped from ends)
    const sentenceCore = getMatchableCore(sentence.original);

    // Find the core in the normalized combined text
    let sentencePos = normalizedCombined.indexOf(sentenceCore, searchPos);

    if (sentencePos === -1) {
      // Try case-insensitive search
      sentencePos = normalizedCombined.toLowerCase().indexOf(sentenceCore.toLowerCase(), searchPos);
    }

    if (sentencePos === -1) {
      // Still not found - try from beginning as fallback
      sentencePos = normalizedCombined.indexOf(sentenceCore);
      if (sentencePos === -1) {
        sentencePos = normalizedCombined.toLowerCase().indexOf(sentenceCore.toLowerCase());
      }
    }

    if (sentencePos === -1) {
      // Sentence truly not found anywhere, skip it
      console.warn(`[Translation] Could not match sentence: "${sentenceCore.substring(0, 50)}..."`);
      continue;
    }

    // Use the server's original text directly (don't re-extract from combinedText)
    // Just modernize the quotes to use consistent curly style
    const modernizedOriginal = modernizeQuotes(sentence.original);
    sentence.original = modernizedOriginal;

    // Modernize and match quote style for translations
    if (sentence.azure) {
      sentence.azure = matchQuoteStyle(modernizedOriginal, modernizeQuotes(sentence.azure));
    }
    if (sentence.groq) {
      sentence.groq = matchQuoteStyle(modernizedOriginal, modernizeQuotes(sentence.groq));
    }

    // Advance search position past the matched core for next iteration
    searchPos = sentencePos + sentenceCore.length;

    // Find which paragraph contains this position
    for (const range of paragraphRanges) {
      if (sentencePos >= range.start && sentencePos < range.end) {
        paragraphSentences.get(range.index)!.push(sentence);
        break;
      }
    }
  }

  // Fix up trailing punctuation that spaCy may have dropped (like closing quotes)
  // Only closing-type quote characters (not opening quotes which start new quoted sections)
  const closingQuoteChars = new Set([
    '"',      // straight double quote (ambiguous, but usually closing after period)
    '\u201D', // right double quote "
    "'",      // straight single quote
    '\u2019', // right single quote '
    '\u00BB', // right guillemet »
  ]);

  // Helper to get trailing quote from a string
  const getTrailingQuote = (text: string): string | null => {
    if (text.length === 0) return null;
    const lastChar = text[text.length - 1];
    return closingQuoteChars.has(lastChar) ? lastChar : null;
  };

  // Helper to check if text ends with a quote
  const endsWithQuote = (text: string): boolean => getTrailingQuote(text) !== null;

  for (const para of includedParagraphs) {
    const sentences = paragraphSentences.get(para.index);
    if (!sentences || sentences.length === 0) continue;

    const paraText = para.text;
    let paraSearchPos = 0;

    for (let i = 0; i < sentences.length; i++) {
      const sentence = sentences[i];
      const sentencePos = paraText.indexOf(sentence.original, paraSearchPos);
      if (sentencePos === -1) continue;

      const sentenceEnd = sentencePos + sentence.original.length;
      paraSearchPos = sentenceEnd;

      // Only grab trailing quotes that IMMEDIATELY follow (no whitespace)
      // This prevents grabbing opening quotes of the next sentence
      let trailingQuote: string | null = null;
      if (sentenceEnd < paraText.length) {
        const nextChar = paraText[sentenceEnd];
        if (closingQuoteChars.has(nextChar)) {
          trailingQuote = nextChar;
          sentence.original = sentence.original + nextChar;
        }
      }

      // If the original now ends with a closing quote, ensure translations do too
      const origTrailingQuote = getTrailingQuote(sentence.original);
      if (origTrailingQuote) {
        // Add the quote to azure translation if it doesn't already end with one
        if (sentence.azure && !endsWithQuote(sentence.azure)) {
          sentence.azure = sentence.azure + origTrailingQuote;
        }
        // Add the quote to groq translation if it doesn't already end with one
        if (sentence.groq && !endsWithQuote(sentence.groq)) {
          sentence.groq = sentence.groq + origTrailingQuote;
        }
      }
    }
  }

  // Build results from matched sentences
  for (const [paraIndex, sentences] of paragraphSentences) {
    if (sentences.length > 0) {
      results.set(paraIndex, {
        sentences,
        translatedAt: Date.now()
      });
    }
  }

  return results;
}
