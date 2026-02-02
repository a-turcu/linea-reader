/**
 * Translation Service - API client for the server
 *
 * Uses Groq LLM for T4T (thought-for-thought) translations with Azure fallback.
 */

import type {
  TranslateParagraphRequest,
  TranslateParagraphResponse,
  SplitSentencesRequest,
  SplitSentencesResponse,
  ParagraphTranslation,
  SentenceTranslation,
  TimingInfo,
  AlignSentencesRequest,
  AlignSentencesResponse,
  SentenceForAlignment
} from '@/types/translation';
import { convertSimAlignToGroups } from '@/lib/alignmentUtils';

const API_BASE = 'http://localhost:8000';

/**
 * Context for logging - passed to server for better log messages
 */
export interface TranslationContext {
  bookTitle?: string;
  pageNumber?: number;  // 0-indexed
}

/**
 * Translate a paragraph using the server's /translate-paragraph endpoint.
 * Uses Groq LLM for T4T translation with Azure fallback.
 *
 * @param signal Optional AbortSignal to cancel the request
 * @param context Optional context for server logging (book title, page number)
 * @param skipAlignment If true, skip alignment for faster translation
 */
export async function translateParagraph(
  text: string,
  sourceLang: string,
  targetLang: string,
  signal?: AbortSignal,
  context?: TranslationContext,
  skipAlignment: boolean = false
): Promise<ParagraphTranslation> {
  const request: TranslateParagraphRequest = {
    text,
    source_lang: sourceLang,
    target_lang: targetLang,
    book_title: context?.bookTitle,
    page_number: context?.pageNumber,
    skip_alignment: skipAlignment
  };

  const response = await fetch(`${API_BASE}/translate-paragraph`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(request),
    signal
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Translation failed: ${error}`);
  }

  const data: TranslateParagraphResponse = await response.json();

  // Convert raw response to our internal format with alignment groups (or null)
  const sentences: SentenceTranslation[] = data.sentences.map(s => ({
    original: s.original,
    azure: s.azure,
    srcTokens: s.src_tokens,
    azureTokens: s.azure_tokens,
    azureAlignments: s.azure_alignments
      ? convertSimAlignToGroups(s.azure_alignments, s.src_tokens, s.azure_tokens)
      : null
  }));

  // Include timing info if available
  const result: ParagraphTranslation = {
    sentences,
    translatedAt: Date.now()
  };

  // Set alignedAt if we have alignments
  if (!skipAlignment) {
    result.alignedAt = Date.now();
  }

  if (data.timing) {
    result.timing = data.timing;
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
 * Determine if a paragraph should be translated.
 *
 * TRANSLATE: Actual content (paragraphs, chapter titles, annotations)
 * DON'T TRANSLATE: Metadata (ISBN, copyright, credits, author names on title pages)
 *
 * Key principle: Real content forms complete sentences. Metadata doesn't.
 * This is language-agnostic.
 */
function shouldTranslate(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;

  const words = trimmed.split(/\s+/).filter(w => w.length > 0);
  const wordCount = words.length;

  // ============================================================
  // 1. DEFINITE METADATA PATTERNS (language-agnostic)
  // ============================================================

  // ISBN pattern
  if (/ISBN[\s\-:]?\d/i.test(trimmed)) return false;

  // Copyright/trademark symbols
  if (/[©®™]/.test(trimmed)) return false;

  // Standalone numbers (page numbers, chapter markers like "1", "2")
  if (/^\d+$/.test(trimmed)) return false;

  // Standalone Roman numerals
  if (/^[IVXLCDM]+$/i.test(trimmed) && wordCount === 1) return false;

  // Year patterns that look like copyright/publication years (e.g., "2009" or "© 2009")
  if (/^\d{4}$/.test(trimmed)) return false;

  // URLs and emails
  if (/https?:\/\/|www\.|@.*\.(com|org|net|nl|de|it|fr|es)/i.test(trimmed)) return false;

  // ============================================================
  // 2. SENTENCE STRUCTURE TEST
  //
  // Real content has sentence structure:
  // - Ends with sentence punctuation (.!?:;) or closing quote
  // - Has reasonable length
  // - Mix of word types
  // ============================================================

  const endsWithSentencePunctuation = /[.!?;:]['""»']?$/.test(trimmed);
  const endsWithClosingQuote = /['""»']$/.test(trimmed);

  // Long text (10+ words) is almost always real content
  if (wordCount >= 10) {
    return true;
  }

  // Medium text (5-9 words) with sentence punctuation is likely content
  if (wordCount >= 5 && endsWithSentencePunctuation) {
    return true;
  }

  // ============================================================
  // 3. SHORT TEXT ANALYSIS (< 5 words)
  //
  // Short text needs more scrutiny - could be:
  // - Chapter title (TRANSLATE) - usually 1-3 words, often single word
  // - Author name (DON'T TRANSLATE) - 2-3 capitalized words
  // - Publisher/credit (DON'T TRANSLATE) - usually has special patterns
  // ============================================================

  if (wordCount < 5) {
    // Short text WITH sentence punctuation is likely a short sentence (translate)
    if (endsWithSentencePunctuation) {
      return true;
    }

    // All-caps multi-word text without punctuation
    // Could be: "HERMAN KOCH" (author) or "CHAPTER ONE" (chapter title)
    // Heuristic: If 2+ words are all caps and look like proper nouns, skip
    const allCapsWords = words.filter(w => /^[A-ZÀÁÂÃÄÅÆÇÈÉÊËÌÍÎÏÐÑÒÓÔÕÖØÙÚÛÜÝ]+$/.test(w) && w.length >= 2);
    if (allCapsWords.length >= 2 && allCapsWords.length === wordCount) {
      // All words are caps - likely a name or title page header
      // But allow single all-caps word (likely chapter title like "APERITIEF")
      return false;
    }

    // Mixed case short text without punctuation
    // Could be chapter title or metadata
    // Allow it - chapter titles are important to translate
    // The worst case is we translate a name, which is harmless
  }

  // ============================================================
  // 4. DEFAULT: TRANSLATE
  //
  // When in doubt, translate. It's better to translate something
  // that didn't need it than to miss actual content.
  // ============================================================

  return true;
}

/**
 * Create a passthrough translation for text that shouldn't be translated.
 * Just mirrors the original text on both sides without actual translation.
 */
function createPassthroughTranslation(text: string): ParagraphTranslation {
  // Tokenize simply by splitting on whitespace
  const tokens = text.trim().split(/\s+/).filter(t => t.length > 0);

  // Create identity alignments (each word maps to itself)
  // Use the correct AlignmentGroup interface: sourceWords, targetWords, groupId
  const alignments: import('@/types/translation').AlignmentGroup[] = tokens.map((_, i) => ({
    sourceWords: [i],
    targetWords: [i],
    groupId: i,
  }));

  const sentence: SentenceTranslation = {
    original: text.trim(),
    azure: text.trim(),      // Same as original (no translation)
    srcTokens: tokens,
    azureTokens: tokens,     // Same tokens
    azureAlignments: alignments,
  };

  return {
    sentences: [sentence],
    translatedAt: Date.now(),
  };
}

/**
 * Progressive translation callback type
 */
export type ProgressiveCallback = (
  results: Map<number, ParagraphTranslation>,
  isComplete: boolean
) => void;

/**
 * Translate multiple paragraphs using Groq LLM.
 * Returns T4T translations.
 *
 * @param paragraphs Array of paragraph texts
 * @param sourceLang Source language code
 * @param targetLang Target language code
 * @param onProgress Callback for results (called once with isComplete=true)
 * @returns Complete translation results
 */
export async function translatePageProgressive(
  paragraphs: { index: number; text: string }[],
  sourceLang: string,
  targetLang: string,
  onProgress: ProgressiveCallback
): Promise<Map<number, ParagraphTranslation>> {
  const results = new Map<number, ParagraphTranslation>();

  if (paragraphs.length === 0) {
    onProgress(results, true);
    return results;
  }

  // Separate paragraphs into translatable and passthrough
  const translatableParagraphs: { index: number; text: string }[] = [];
  const passthroughParagraphs: { index: number; text: string }[] = [];

  for (const para of paragraphs) {
    if (shouldTranslate(para.text)) {
      translatableParagraphs.push(para);
    } else {
      passthroughParagraphs.push(para);
    }
  }

  // Add passthrough translations immediately
  for (const para of passthroughParagraphs) {
    results.set(para.index, createPassthroughTranslation(para.text));
  }

  // If nothing to translate, return early
  if (translatableParagraphs.length === 0) {
    onProgress(results, true);
    return results;
  }

  // Collect paragraphs up to word limit
  let totalWords = 0;
  const includedParagraphs: { index: number; text: string }[] = [];

  for (const para of translatableParagraphs) {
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
  const translatedResults = matchSentencesToParagraphs(fullResult, includedParagraphs, combinedText);

  // Merge translated results with passthrough results
  for (const [index, translation] of translatedResults) {
    results.set(index, translation);
  }

  // Notify with complete results
  onProgress(results, true);
  return results;
}

/**
 * Helper to match sentences back to paragraphs
 */
function matchSentencesToParagraphs(
  translation: ParagraphTranslation,
  paragraphs: { index: number; text: string }[],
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
        translatedAt: Date.now()
      });
    }
  }

  return results;
}

/**
 * Translate multiple paragraphs at once (whole page batch translation)
 *
 * Pipeline:
 * 1. Filter out metadata paragraphs (ISBN, copyright, etc.) - these get passthrough
 * 2. Collect translatable paragraphs up to MAX_WORDS limit
 * 3. Join with newlines and send as single request
 * 4. Server uses spaCy to split sentences, translates via LLM
 * 5. Match returned sentences back to original paragraphs
 *
 * @param paragraphs Array of paragraph texts
 * @param sourceLang Source language code
 * @param targetLang Target language code
 * @param signal Optional AbortSignal to cancel the request
 * @param context Optional context for server logging (book title, page number)
 * @returns Map of paragraph index -> ParagraphTranslation
 */
export async function translatePage(
  paragraphs: { index: number; text: string }[],
  sourceLang: string,
  targetLang: string,
  signal?: AbortSignal,
  context?: TranslationContext
): Promise<Map<number, ParagraphTranslation>> {
  const results = new Map<number, ParagraphTranslation>();

  if (paragraphs.length === 0) return results;

  // Separate paragraphs into translatable and passthrough
  const translatableParagraphs: { index: number; text: string }[] = [];
  const passthroughParagraphs: { index: number; text: string }[] = [];

  for (const para of paragraphs) {
    if (shouldTranslate(para.text)) {
      translatableParagraphs.push(para);
    } else {
      passthroughParagraphs.push(para);
    }
  }

  // Add passthrough translations immediately (no API call needed)
  for (const para of passthroughParagraphs) {
    results.set(para.index, createPassthroughTranslation(para.text));
  }

  // If nothing to translate, return early
  if (translatableParagraphs.length === 0) return results;

  // Collect paragraphs up to word limit
  let totalWords = 0;
  const includedParagraphs: { index: number; text: string }[] = [];

  for (const para of translatableParagraphs) {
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
  const translation = await translateParagraph(combinedText, sourceLang, targetLang, signal, context);

  // Match sentences to paragraphs using positional matching
  // Find where each sentence.original appears in combinedText and assign to correct paragraph
  const paragraphSentences = new Map<number, SentenceTranslation[]>();

  // Initialize empty arrays for each paragraph
  for (const para of includedParagraphs) {
    paragraphSentences.set(para.index, []);
  }

  // Track search position to match sentences in order (prevents earlier occurrences
  // from stealing matches meant for later sentences)
  let searchPos = 0;

  for (const sentence of translation.sentences) {
    // Find position of this sentence starting from where we left off
    let sentencePos = combinedText.indexOf(sentence.original, searchPos);

    if (sentencePos === -1) {
      // Sentence not found exactly - try case-insensitive search from searchPos
      const lowerCombined = combinedText.toLowerCase();
      const lowerSentence = sentence.original.toLowerCase();
      sentencePos = lowerCombined.indexOf(lowerSentence, searchPos);

      if (sentencePos === -1) {
        // Still not found - try from beginning as fallback
        sentencePos = combinedText.indexOf(sentence.original);
        if (sentencePos === -1) {
          sentencePos = lowerCombined.indexOf(lowerSentence);
        }
      }
    }

    if (sentencePos === -1) {
      // Sentence truly not found anywhere, skip it
      continue;
    }

    // Advance search position past this sentence for next iteration
    searchPos = sentencePos + sentence.original.length;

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

      // If the original now ends with a closing quote, ensure translation does too
      const origTrailingQuote = getTrailingQuote(sentence.original);
      if (origTrailingQuote) {
        // Add the quote to translation if it doesn't already end with one
        if (sentence.azure && !endsWithQuote(sentence.azure)) {
          sentence.azure = sentence.azure + origTrailingQuote;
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

/**
 * Translate page without alignment (fast path).
 * Returns translations immediately - alignments will be null.
 * Call alignTranslations() separately to add alignments.
 *
 * @param paragraphs Array of paragraph texts
 * @param sourceLang Source language code
 * @param targetLang Target language code
 * @param signal Optional AbortSignal to cancel the request
 * @param context Optional context for server logging
 * @returns Map of paragraph index -> ParagraphTranslation (without alignments)
 */
export async function translatePageFast(
  paragraphs: { index: number; text: string }[],
  sourceLang: string,
  targetLang: string,
  signal?: AbortSignal,
  context?: TranslationContext
): Promise<Map<number, ParagraphTranslation>> {
  const results = new Map<number, ParagraphTranslation>();

  if (paragraphs.length === 0) return results;

  // Separate paragraphs into translatable and passthrough
  const translatableParagraphs: { index: number; text: string }[] = [];
  const passthroughParagraphs: { index: number; text: string }[] = [];

  for (const para of paragraphs) {
    if (shouldTranslate(para.text)) {
      translatableParagraphs.push(para);
    } else {
      passthroughParagraphs.push(para);
    }
  }

  // Add passthrough translations immediately
  for (const para of passthroughParagraphs) {
    results.set(para.index, createPassthroughTranslation(para.text));
  }

  if (translatableParagraphs.length === 0) return results;

  // Collect paragraphs up to word limit
  let totalWords = 0;
  const includedParagraphs: { index: number; text: string }[] = [];

  for (const para of translatableParagraphs) {
    const wordCount = countWords(para.text);
    if (totalWords + wordCount > MAX_WORDS && includedParagraphs.length > 0) {
      break;
    }
    includedParagraphs.push(para);
    totalWords += wordCount;
  }

  // Build combined text
  let combinedText = '';
  for (let i = 0; i < includedParagraphs.length; i++) {
    combinedText += includedParagraphs[i].text;
    if (i < includedParagraphs.length - 1) {
      combinedText += '\n\n';
    }
  }

  // Translate WITHOUT alignment (skip_alignment=true)
  const translation = await translateParagraph(
    combinedText,
    sourceLang,
    targetLang,
    signal,
    context,
    true  // skipAlignment
  );

  // Match sentences to paragraphs
  const matched = matchSentencesToParagraphs(translation, includedParagraphs, combinedText);

  // Merge results
  for (const [index, trans] of matched) {
    results.set(index, trans);
  }

  return results;
}

/**
 * Add alignments to already-translated paragraphs.
 * Call this after translatePageFast() to complete the translation.
 *
 * @param translations Map of paragraph translations (with null alignments)
 * @param sourceLang Source language code
 * @param targetLang Target language code
 * @param signal Optional AbortSignal to cancel the request
 * @param context Optional context for server logging
 * @returns Updated map with alignments added
 */
export async function alignTranslations(
  translations: Map<number, ParagraphTranslation>,
  sourceLang: string,
  targetLang: string,
  signal?: AbortSignal,
  context?: TranslationContext
): Promise<Map<number, ParagraphTranslation>> {
  // Collect all sentences that need alignment
  const sentencesToAlign: SentenceForAlignment[] = [];
  const sentenceMapping: { paraIndex: number; sentenceIndex: number }[] = [];

  for (const [paraIndex, para] of translations) {
    for (let i = 0; i < para.sentences.length; i++) {
      const sentence = para.sentences[i];
      // Only align sentences that don't have alignments yet
      if (sentence.azureAlignments === null) {
        sentencesToAlign.push({
          original: sentence.original,
          translation: sentence.azure,
          src_tokens: sentence.srcTokens,
          tgt_tokens: sentence.azureTokens
        });
        sentenceMapping.push({ paraIndex, sentenceIndex: i });
      }
    }
  }

  if (sentencesToAlign.length === 0) {
    return translations;
  }

  // Call the alignment endpoint
  const request: AlignSentencesRequest = {
    sentences: sentencesToAlign,
    source_lang: sourceLang,
    target_lang: targetLang,
    book_title: context?.bookTitle,
    page_number: context?.pageNumber
  };

  const response = await fetch(`${API_BASE}/align-sentences`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(request),
    signal
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Alignment failed: ${error}`);
  }

  const data: AlignSentencesResponse = await response.json();

  // Update translations with alignment data
  const updatedTranslations = new Map<number, ParagraphTranslation>();

  for (const [paraIndex, para] of translations) {
    // Clone the paragraph
    const updatedPara: ParagraphTranslation = {
      ...para,
      sentences: [...para.sentences],
      alignedAt: Date.now()
    };
    updatedTranslations.set(paraIndex, updatedPara);
  }

  // Apply alignments
  for (let i = 0; i < data.alignments.length; i++) {
    const alignment = data.alignments[i];
    const mapping = sentenceMapping[i];
    const para = updatedTranslations.get(mapping.paraIndex);
    if (para) {
      const sentence = para.sentences[mapping.sentenceIndex];
      // Clone sentence and add alignments
      para.sentences[mapping.sentenceIndex] = {
        ...sentence,
        azureAlignments: convertSimAlignToGroups(
          alignment.azure_alignments,
          sentence.srcTokens,
          sentence.azureTokens
        )
      };
    }
  }

  return updatedTranslations;
}
