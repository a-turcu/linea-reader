/**
 * Translation Service - API client for the server
 *
 * Uses Groq LLM for T4T (thought-for-thought) translations.
 */

import type {
  TranslateParagraphRequest,
  TranslateParagraphResponse,
  ParagraphTranslation,
  SentenceTranslation,
  TimingInfo,
  AlignSentencesRequest,
  AlignSentencesResponse,
  SentenceForAlignment,
  AlignmentGroup,
  DetectIdiomsRequest,
  DetectIdiomsResponse,
  SerializedAlignmentGroup,
} from '@/types/translation';
import { convertSimAlignToGroups, normalizeQuotes } from '@/lib/alignmentUtils';

// In production: set NEXT_PUBLIC_API_URL=/api (proxied through Next.js API route to RunPod)
// In development: defaults to http://localhost:8000 (direct to local server)
const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';

type RawSentence = TranslateParagraphResponse['sentences'][number];

/**
 * Check if text is only punctuation/quotes/whitespace (orphaned quote fragment).
 */
function isOnlyPunctuation(text: string): boolean {
  return /^[\s\p{P}]*$/u.test(text) && text.trim().length > 0;
}

/**
 * Merge orphaned punctuation-only sentences into their neighbors.
 * spaCy sometimes splits quotes into separate "sentences", which shifts
 * the LLM's numbered translation format and causes misaligned results.
 *
 * Leading orphans prepend to the next sentence (with translation recovery).
 * Trailing orphans append to the previous sentence.
 */
function mergeOrphanedPunctuationSentences(sentences: RawSentence[]): RawSentence[] {
  if (sentences.length <= 1) return sentences;

  const result: RawSentence[] = [];
  let pendingOrphan: RawSentence | null = null;

  for (const sent of sentences) {
    if (isOnlyPunctuation(sent.original)) {
      if (result.length > 0) {
        // Trailing orphan: merge into previous
        const prev = result[result.length - 1];
        prev.original = prev.original + sent.original;
        prev.src_tokens = [...prev.src_tokens, ...sent.src_tokens];
      } else {
        // Leading orphan: save to prepend to next
        pendingOrphan = sent;
      }
    } else {
      if (pendingOrphan) {
        // Prepend orphan's original/tokens into this sentence
        const offset = pendingOrphan.src_tokens.length;
        sent.original = pendingOrphan.original + sent.original;
        sent.src_tokens = [...pendingOrphan.src_tokens, ...sent.src_tokens];

        // If this sentence lost its translation (orphan stole it), recover
        // from the orphan and strip any leaked number prefix
        if (!sent.t4t && pendingOrphan.t4t) {
          sent.t4t = pendingOrphan.t4t.replace(/^\d+[.)]?\s+/, '');
          sent.t4t_tokens = pendingOrphan.t4t_tokens.filter(t => !/^\d+[.)]?$/.test(t));
          sent.t4t_alignments = pendingOrphan.t4t_alignments;
        }

        // Shift source alignment indices to account for prepended tokens
        if (sent.t4t_alignments && offset > 0) {
          sent.t4t_alignments = {
            ...sent.t4t_alignments,
            fwd: sent.t4t_alignments.fwd.map(([s, t]) => [s + offset, t] as [number, number]),
            primary: sent.t4t_alignments.primary.map(([s, t]) => [s + offset, t] as [number, number]),
            graded: sent.t4t_alignments.graded?.map(p => ({ ...p, src: p.src + offset })),
          };
        }
        pendingOrphan = null;
      }
      result.push(sent);
    }
  }

  if (result.length === 0 && pendingOrphan) {
    return [pendingOrphan];
  }

  return result;
}

/**
 * Context for logging - passed to server for better log messages
 */
export interface TranslationContext {
  bookTitle?: string;
  pageNumber?: number;  // 0-indexed
}

export interface TranslatePageResult {
  translations: Map<number, ParagraphTranslation>;
  warnings: string[];
}

export interface AlignResult {
  translations: Map<number, ParagraphTranslation>;
  warnings: string[];
}

/**
 * Translate a paragraph using the /translate endpoint.
 * Uses Groq LLM for T4T translation.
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
): Promise<{ translation: ParagraphTranslation; warnings: string[] }> {
  const request: TranslateParagraphRequest = {
    text,
    source_lang: sourceLang,
    target_lang: targetLang,
    book_title: context?.bookTitle,
    page_number: context?.pageNumber,
    skip_alignment: skipAlignment
  };

  const response = await fetch(`${API_BASE}/translate`, {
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
    t4t: s.t4t,
    srcTokens: s.src_tokens,
    t4tTokens: s.t4t_tokens,
    t4tAlignments: s.t4t_alignments
      ? convertSimAlignToGroups(s.t4t_alignments, s.src_tokens, s.t4t_tokens)
      : null
  }));

  // Include timing info if available
  const result: ParagraphTranslation = {
    sentences,
    translatedAt: Date.now()
  };

  // Set alignedAt only if alignments are actually present in the response
  const hasAlignments = sentences.some(s => s.t4tAlignments !== null);
  if (hasAlignments) {
    result.alignedAt = Date.now();
  }

  if (data.timing) {
    result.timing = data.timing;
  }

  return { translation: result, warnings: data.warnings ?? [] };
}

/**
 * Check server health
 */
export async function checkServerHealth(): Promise<{
  status: string;
  model_loaded: boolean;
  groq_configured: boolean;
}> {
  const response = await fetch(`${API_BASE}/health`);
  if (!response.ok) {
    throw new Error('Server health check failed');
  }
  return response.json();
}

/**
 * Wait for the server to be ready, retrying with backoff.
 * Use before batch operations to avoid sending translation requests during cold start.
 *
 * NOTE: Always returns true while using Vercel functions (no cold boot).
 * Kept for potential future RunPod reuse.
 */
export async function waitForServer(_maxRetries: number = 5, _initialDelayMs: number = 3_000): Promise<boolean> {
  // No-op: Vercel functions are always ready
  return true;
}

/**
 * Fire-and-forget ping to start RunPod cold boot early.
 * Deduplicated: only pings once per 60s window.
 *
 * NOTE: No-op while using Vercel functions (no cold boot needed).
 * Kept for potential future RunPod reuse.
 */
export function warmupServer(): void {
  // No-op: Vercel functions don't need cold-boot warmup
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
    t4t: text.trim(),        // Same as original (no translation)
    srcTokens: tokens,
    t4tTokens: tokens,       // Same tokens
    t4tAlignments: alignments,
  };

  return {
    sentences: [sentence],
    translatedAt: Date.now(),
  };
}

/**
 * Separate paragraphs into translatable content vs metadata passthrough.
 */
function filterTranslatableParagraphs(
  paragraphs: { index: number; text: string }[]
): {
  translatable: { index: number; text: string }[];
  passthrough: { index: number; text: string }[];
} {
  const translatable: { index: number; text: string }[] = [];
  const passthrough: { index: number; text: string }[] = [];

  for (const para of paragraphs) {
    if (shouldTranslate(para.text)) {
      translatable.push(para);
    } else {
      passthrough.push(para);
    }
  }

  return { translatable, passthrough };
}

/**
 * Collect paragraphs up to MAX_WORDS limit for a single API call.
 */
function collectParagraphsUpToLimit(
  paragraphs: { index: number; text: string }[]
): { index: number; text: string }[] {
  let totalWords = 0;
  const included: { index: number; text: string }[] = [];

  for (const para of paragraphs) {
    const wordCount = countWords(para.text);
    if (totalWords + wordCount > MAX_WORDS && included.length > 0) {
      break;
    }
    included.push(para);
    totalWords += wordCount;
  }

  return included;
}

/**
 * Join paragraphs into a single text block separated by double newlines.
 */
function buildCombinedText(
  paragraphs: { index: number; text: string }[]
): string {
  return paragraphs.map(p => p.text).join('\n\n');
}

/**
 * Strip N trailing characters from a sentence's original and srcTokens.
 * Used to remove extra quotes the server's cross-paragraph orphan merger erroneously added.
 * normalizeQuotes does 1:1 char replacement so stripping the same count from the original works.
 */
function stripTrailingChars(sentence: SentenceTranslation, count: number): void {
  sentence.original = sentence.original.slice(0, -count);

  // Also strip from srcTokens (the last token has the extra chars appended)
  if (sentence.srcTokens.length > 0) {
    const lastIdx = sentence.srcTokens.length - 1;
    const lastToken = sentence.srcTokens[lastIdx];
    const trimmed = lastToken.slice(0, -count);
    if (trimmed.length > 0) {
      sentence.srcTokens[lastIdx] = trimmed;
    } else {
      // Entire last token was just quote chars — remove it
      sentence.srcTokens.pop();
    }
  }
}

/**
 * Try to find a sentence in a text using multiple strategies:
 * 1. Exact match, 2. Case-insensitive, 3. From beginning, 4. Strip trailing quotes
 * Returns the position and the actual matched length (may differ from original.length
 * when trailing quotes were stripped).
 */
const QUOTE_CHARS_SET = new Set([`'`, `"`]);
function findSentenceInText(
  original: string,
  text: string,
  fromPos: number
): { pos: number; matchedLen: number; strippedTrailingChars: number } {
  // Normalize quotes in sentence.original so curly quotes from the server
  // (e.g. U+2018/U+2019) match the already-normalized combinedText.
  const normalized = normalizeQuotes(original);

  // 1. Exact match from current position
  let pos = text.indexOf(normalized, fromPos);
  if (pos !== -1) return { pos, matchedLen: normalized.length, strippedTrailingChars: 0 };

  // 2. Case-insensitive from current position
  const lowerText = text.toLowerCase();
  pos = lowerText.indexOf(normalized.toLowerCase(), fromPos);
  if (pos !== -1) return { pos, matchedLen: normalized.length, strippedTrailingChars: 0 };

  // 3. Exact match from beginning (in case order shifted)
  pos = text.indexOf(normalized);
  if (pos !== -1) return { pos, matchedLen: normalized.length, strippedTrailingChars: 0 };

  // 4. Case-insensitive from beginning
  pos = lowerText.indexOf(normalized.toLowerCase());
  if (pos !== -1) return { pos, matchedLen: normalized.length, strippedTrailingChars: 0 };

  // 5. Strip trailing quotes (server's orphan merger may add extra quotes across paragraphs)
  let stripped = normalized;
  while (stripped.length > 0 && QUOTE_CHARS_SET.has(stripped[stripped.length - 1])) {
    stripped = stripped.slice(0, -1);
  }
  const numStripped = normalized.length - stripped.length;
  if (stripped.length > 0 && numStripped > 0) {
    pos = text.indexOf(stripped, fromPos);
    if (pos !== -1) return { pos, matchedLen: stripped.length, strippedTrailingChars: numStripped };
    pos = text.indexOf(stripped);
    if (pos !== -1) return { pos, matchedLen: stripped.length, strippedTrailingChars: numStripped };
  }

  // 6. NFC normalization: EPUB text may use NFD (decomposed accents like e + ̀)
  // while the server returns NFC (precomposed like è). Normalize both to NFC.
  const nfcNormalized = normalized.normalize('NFC');
  const nfcText = text.normalize('NFC');
  if (nfcNormalized !== normalized || nfcText !== text) {
    pos = nfcText.indexOf(nfcNormalized, fromPos);
    if (pos !== -1) {
      // Map NFC position back to original text position.
      // Since NFC can change string length (merging code points), we need to find
      // the corresponding position in the original text.
      const mappedPos = mapNfcPosToOriginal(text, nfcText, pos);
      const mappedEnd = mapNfcPosToOriginal(text, nfcText, pos + nfcNormalized.length);
      return { pos: mappedPos, matchedLen: mappedEnd - mappedPos, strippedTrailingChars: 0 };
    }
  }

  // 7. Strip inline page/line references (OCR artifacts like "5-15", "6-20").
  // The LLM may drop these from the source text, causing exact match failure.
  const stripRefs = (s: string) => s.replace(/\s+\d{1,3}-\d{1,3}(?=\s|$)/g, '').replace(/  +/g, ' ');
  const refsStrippedNormalized = stripRefs(normalized);
  const refsStrippedText = stripRefs(text);
  if (refsStrippedNormalized !== normalized || refsStrippedText !== text) {
    pos = refsStrippedText.indexOf(refsStrippedNormalized, fromPos);
    if (pos === -1) {
      pos = refsStrippedText.indexOf(refsStrippedNormalized);
    }
    if (pos !== -1) {
      // Map position back: walk original text to find corresponding position.
      // Since we only removed whitespace+digits, we can scan for the first word.
      const firstWord = refsStrippedNormalized.split(/\s+/)[0];
      if (firstWord) {
        const approxPos = text.indexOf(firstWord, Math.max(0, fromPos));
        if (approxPos !== -1) {
          // Find the end by locating the last word
          const words = refsStrippedNormalized.split(/\s+/).filter(w => w.length > 0);
          const lastWord = words[words.length - 1];
          const lastWordPos = text.indexOf(lastWord, approxPos);
          if (lastWordPos !== -1) {
            const matchEnd = lastWordPos + lastWord.length;
            return { pos: approxPos, matchedLen: matchEnd - approxPos, strippedTrailingChars: 0 };
          }
        }
      }
    }
  }

  return { pos: -1, matchedLen: 0, strippedTrailingChars: 0 };
}

/**
 * Map a position in NFC-normalized text back to the original text.
 * Walks both strings in parallel counting characters.
 */
function mapNfcPosToOriginal(original: string, nfc: string, nfcPos: number): number {
  // If strings are same length, positions map 1:1
  if (original.length === nfc.length) return nfcPos;

  let origIdx = 0;
  let nfcIdx = 0;
  while (nfcIdx < nfcPos && origIdx < original.length) {
    // Get the code point at each position
    const origCp = original.codePointAt(origIdx)!;
    const nfcCp = nfc.codePointAt(nfcIdx)!;

    // Advance by the character's UTF-16 length
    origIdx += origCp > 0xFFFF ? 2 : 1;
    nfcIdx += nfcCp > 0xFFFF ? 2 : 1;

    // If original has combining characters that NFC merged, skip them
    while (origIdx < original.length) {
      const cat = charCategory(original.codePointAt(origIdx)!);
      if (cat === 'M') { // Mark (combining character)
        origIdx++;
      } else {
        break;
      }
    }
  }
  return origIdx;
}

/** Get Unicode general category single-letter prefix */
function charCategory(cp: number): string {
  // Combining marks are in range U+0300-U+036F (common), U+0483-U+0489, etc.
  // This is a simplified check for the most common combining marks
  if ((cp >= 0x0300 && cp <= 0x036F) ||  // Combining Diacritical Marks
      (cp >= 0x0483 && cp <= 0x0489) ||  // Cyrillic combining marks
      (cp >= 0x0591 && cp <= 0x05BD) ||  // Hebrew combining marks
      (cp >= 0x0610 && cp <= 0x061A) ||  // Arabic combining marks
      (cp >= 0x064B && cp <= 0x065F) ||  // Arabic combining marks
      (cp >= 0x0300 && cp <= 0x036F)) {  // Most common range
    return 'M';
  }
  return 'L'; // Not a combining mark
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

  // Normalize quotes for matching: the server normalizes quotes in sentence.original,
  // but combinedText may have curly/smart quotes from the EPUB source.
  // normalizeQuotes does 1:1 char replacement, so string positions are preserved.
  const normalizedCombined = normalizeQuotes(combinedText);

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

  // Match sentences to paragraphs using normalized text
  let searchPos = 0;
  for (const sentence of translation.sentences) {
    const { pos: sentencePos, matchedLen, strippedTrailingChars } = findSentenceInText(
      sentence.original, normalizedCombined, searchPos
    );

    if (sentencePos === -1) continue;

    // Strip extra trailing quotes the server's orphan merger erroneously added
    if (strippedTrailingChars > 0) {
      stripTrailingChars(sentence, strippedTrailingChars);
    }

    searchPos = sentencePos + matchedLen;

    for (const range of paragraphRanges) {
      if (sentencePos >= range.start && sentencePos < range.end) {
        paragraphSentences.get(range.index)!.push(sentence);
        break;
      }
    }
  }

  // Trailing quote repair: spaCy sometimes splits closing quotes into separate "sentences".
  // Re-attach closing quotes that immediately follow a sentence in the source paragraph.
  const closingQuoteChars = new Set(['"', "'", '\u201D', '\u2019', '\u00BB']);

  for (const para of paragraphs) {
    const sentences = paragraphSentences.get(para.index);
    if (!sentences || sentences.length === 0) continue;

    const paraText = normalizeQuotes(para.text);
    let paraSearchPos = 0;

    for (const sentence of sentences) {
      const normalizedOriginal = normalizeQuotes(sentence.original);
      const sentencePos = paraText.indexOf(normalizedOriginal, paraSearchPos);
      if (sentencePos === -1) continue;

      const sentenceEnd = sentencePos + normalizedOriginal.length;
      paraSearchPos = sentenceEnd;

      // Grab trailing quotes that IMMEDIATELY follow (no whitespace)
      if (sentenceEnd < paraText.length) {
        const nextChar = paraText[sentenceEnd];
        if (closingQuoteChars.has(nextChar)) {
          sentence.original = sentence.original + nextChar;
          // Add the quote to translation if it doesn't already end with one
          if (sentence.t4t && !closingQuoteChars.has(sentence.t4t[sentence.t4t.length - 1])) {
            sentence.t4t = sentence.t4t + nextChar;
          }
        }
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

  // Separate metadata from content; add passthrough translations immediately
  const { translatable: translatableParagraphs, passthrough: passthroughParagraphs } =
    filterTranslatableParagraphs(paragraphs);

  for (const para of passthroughParagraphs) {
    results.set(para.index, createPassthroughTranslation(para.text));
  }

  if (translatableParagraphs.length === 0) return results;

  const includedParagraphs = collectParagraphsUpToLimit(translatableParagraphs);
  const combinedText = buildCombinedText(includedParagraphs);

  // Track paragraph byte ranges for sentence matching
  const paragraphRanges: { index: number; start: number; end: number }[] = [];
  let pos = 0;
  for (let i = 0; i < includedParagraphs.length; i++) {
    const start = pos;
    pos += includedParagraphs[i].text.length;
    paragraphRanges.push({ index: includedParagraphs[i].index, start, end: pos });
    if (i < includedParagraphs.length - 1) pos += 2; // "\n\n" separator
  }

  // Call the translate endpoint
  const { translation, warnings: translateWarnings } = await translateParagraph(combinedText, sourceLang, targetLang, signal, context);
  if (translateWarnings.length > 0) {
    console.warn('translatePage warnings:', translateWarnings);
  }

  // Match sentences to paragraphs using positional matching
  // Normalize quotes for matching: server normalizes quotes in sentence.original,
  // but combinedText may have curly/smart quotes from the EPUB source.
  // normalizeQuotes does 1:1 char replacement, so paragraph range positions are preserved.
  const normalizedCombined = normalizeQuotes(combinedText);

  const paragraphSentences = new Map<number, SentenceTranslation[]>();

  // Initialize empty arrays for each paragraph
  for (const para of includedParagraphs) {
    paragraphSentences.set(para.index, []);
  }

  // Track search position to match sentences in order (prevents earlier occurrences
  // from stealing matches meant for later sentences)
  let searchPos = 0;

  for (const sentence of translation.sentences) {
    const { pos: sentencePos, matchedLen, strippedTrailingChars } = findSentenceInText(
      sentence.original, normalizedCombined, searchPos
    );

    if (sentencePos === -1) {
      // Sentence truly not found anywhere, skip it
      continue;
    }

    // Strip extra trailing quotes the server's orphan merger erroneously added
    if (strippedTrailingChars > 0) {
      stripTrailingChars(sentence, strippedTrailingChars);
    }

    // Advance search position past this sentence for next iteration
    searchPos = sentencePos + matchedLen;

    // Find which paragraph contains this position
    for (const range of paragraphRanges) {
      if (sentencePos >= range.start && sentencePos < range.end) {
        paragraphSentences.get(range.index)!.push(sentence);
        break;
      }
    }
  }

  // Trailing quote repair: spaCy sometimes splits closing quotes (e.g. the " at the end of
  // «Dat is goed.») into separate single-char "sentences". After sentence-to-paragraph matching,
  // closing quotes that immediately follow a sentence in the source paragraph are re-attached to
  // both the original and the translation so the displayed text matches the book.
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

    const paraText = normalizeQuotes(para.text);
    let paraSearchPos = 0;

    for (let i = 0; i < sentences.length; i++) {
      const sentence = sentences[i];
      const normalizedOriginal = normalizeQuotes(sentence.original);
      const sentencePos = paraText.indexOf(normalizedOriginal, paraSearchPos);
      if (sentencePos === -1) continue;

      const sentenceEnd = sentencePos + normalizedOriginal.length;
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
        if (sentence.t4t && !endsWithQuote(sentence.t4t)) {
          sentence.t4t = sentence.t4t + origTrailingQuote;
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
): Promise<TranslatePageResult> {
  const results = new Map<number, ParagraphTranslation>();

  if (paragraphs.length === 0) return { translations: results, warnings: [] };

  // Separate metadata from content; add passthrough translations immediately
  const { translatable: translatableParagraphs, passthrough: passthroughParagraphs } =
    filterTranslatableParagraphs(paragraphs);

  for (const para of passthroughParagraphs) {
    results.set(para.index, createPassthroughTranslation(para.text));
  }

  if (translatableParagraphs.length === 0) return { translations: results, warnings: [] };

  const includedParagraphs = collectParagraphsUpToLimit(translatableParagraphs);
  const combinedText = buildCombinedText(includedParagraphs);

  // Translate WITHOUT alignment (skip_alignment=true)
  const { translation, warnings } = await translateParagraph(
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

  return { translations: results, warnings };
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
): Promise<AlignResult> {
  // Collect all sentences that need alignment
  const sentencesToAlign: SentenceForAlignment[] = [];
  const sentenceMapping: { paraIndex: number; sentenceIndex: number }[] = [];

  for (const [paraIndex, para] of translations) {
    for (let i = 0; i < para.sentences.length; i++) {
      const sentence = para.sentences[i];
      // Only align sentences that don't have alignments yet
      if (sentence.t4tAlignments === null) {
        sentencesToAlign.push({
          original: sentence.original,
          translation: sentence.t4t,
          src_tokens: sentence.srcTokens,
          tgt_tokens: sentence.t4tTokens
        });
        sentenceMapping.push({ paraIndex, sentenceIndex: i });
      }
    }
  }

  if (sentencesToAlign.length === 0) {
    return { translations, warnings: [] };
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
  const alignWarnings: string[] = data.warnings ?? [];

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
      const groups = (alignment.alignment_groups ?? []).map(g => {
        if (!g) return g;
        return {
          ...g,
          pairInfo: g.pairInfo ? new Map(Object.entries(g.pairInfo)) : undefined,
        };
      });
      para.sentences[mapping.sentenceIndex] = {
        ...sentence,
        t4tAlignments: groups as AlignmentGroup[],
      };
    }
  }

  return { translations: updatedTranslations, warnings: alignWarnings };
}

/**
 * Phase 1 align-only: get word alignments without idiom detection.
 * Same as alignTranslations but sends skip_idioms: true.
 * Returns translations with alignment groups but no idiom highlighting.
 */
export async function alignOnly(
  translations: Map<number, ParagraphTranslation>,
  sourceLang: string,
  targetLang: string,
  signal?: AbortSignal,
  context?: TranslationContext
): Promise<AlignResult> {
  const sentencesToAlign: SentenceForAlignment[] = [];
  const sentenceMapping: { paraIndex: number; sentenceIndex: number }[] = [];

  for (const [paraIndex, para] of translations) {
    for (let i = 0; i < para.sentences.length; i++) {
      const sentence = para.sentences[i];
      if (sentence.t4tAlignments === null) {
        sentencesToAlign.push({
          original: sentence.original,
          translation: sentence.t4t,
          src_tokens: sentence.srcTokens,
          tgt_tokens: sentence.t4tTokens
        });
        sentenceMapping.push({ paraIndex, sentenceIndex: i });
      }
    }
  }

  if (sentencesToAlign.length === 0) {
    return { translations, warnings: [] };
  }

  const request: AlignSentencesRequest = {
    sentences: sentencesToAlign,
    source_lang: sourceLang,
    target_lang: targetLang,
    book_title: context?.bookTitle,
    page_number: context?.pageNumber,
    skip_idioms: true,
  };

  const response = await fetch(`${API_BASE}/align-sentences`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
    signal
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Alignment failed: ${error}`);
  }

  const data: AlignSentencesResponse = await response.json();
  const alignWarnings: string[] = data.warnings ?? [];

  const updatedTranslations = new Map<number, ParagraphTranslation>();
  for (const [paraIndex, para] of translations) {
    const updatedPara: ParagraphTranslation = {
      ...para,
      sentences: [...para.sentences],
      alignedAt: Date.now(),
      hasIdioms: false,
    };
    updatedTranslations.set(paraIndex, updatedPara);
  }

  for (let i = 0; i < data.alignments.length; i++) {
    const alignment = data.alignments[i];
    const mapping = sentenceMapping[i];
    const para = updatedTranslations.get(mapping.paraIndex);
    if (para) {
      const sentence = para.sentences[mapping.sentenceIndex];
      const groups = (alignment.alignment_groups ?? []).map(g => {
        if (!g) return g;
        return {
          ...g,
          pairInfo: g.pairInfo ? new Map(Object.entries(g.pairInfo)) : undefined,
        };
      });
      para.sentences[mapping.sentenceIndex] = {
        ...sentence,
        t4tAlignments: groups as AlignmentGroup[],
      };
    }
  }

  return { translations: updatedTranslations, warnings: alignWarnings };
}

/**
 * Phase 2 idiom enrichment: detect idioms and merge into existing alignment groups.
 * Sends existing alignment groups to /api/detect-idioms endpoint.
 * Returns updated translations with idiom groups merged in.
 */
export async function detectIdiomsForPage(
  translations: Map<number, ParagraphTranslation>,
  sourceLang: string,
  targetLang: string,
  signal?: AbortSignal,
  context?: TranslationContext
): Promise<AlignResult> {
  const sentencesForIdioms: SentenceForAlignment[] = [];
  const alignmentGroupsPerSentence: (SerializedAlignmentGroup | null)[][] = [];
  const sentenceMapping: { paraIndex: number; sentenceIndex: number }[] = [];

  for (const [paraIndex, para] of translations) {
    for (let i = 0; i < para.sentences.length; i++) {
      const sentence = para.sentences[i];
      if (sentence.t4tAlignments) {
        sentencesForIdioms.push({
          original: sentence.original,
          translation: sentence.t4t,
          src_tokens: sentence.srcTokens,
          tgt_tokens: sentence.t4tTokens,
        });
        // Serialize alignment groups for the request
        const serialized = sentence.t4tAlignments.map(g => {
          if (!g) return null;
          return {
            ...g,
            pairInfo: g.pairInfo ? Object.fromEntries(g.pairInfo) : undefined,
          };
        });
        alignmentGroupsPerSentence.push(serialized);
        sentenceMapping.push({ paraIndex, sentenceIndex: i });
      }
    }
  }

  if (sentencesForIdioms.length === 0) {
    return { translations, warnings: [] };
  }

  const request: DetectIdiomsRequest = {
    sentences: sentencesForIdioms,
    source_lang: sourceLang,
    alignment_groups: alignmentGroupsPerSentence,
  };

  const response = await fetch(`${API_BASE}/detect-idioms`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
    signal
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Idiom detection failed: ${error}`);
  }

  const data: DetectIdiomsResponse = await response.json();

  const updatedTranslations = new Map<number, ParagraphTranslation>();
  for (const [paraIndex, para] of translations) {
    const updatedPara: ParagraphTranslation = {
      ...para,
      sentences: [...para.sentences],
      hasIdioms: true,
    };
    updatedTranslations.set(paraIndex, updatedPara);
  }

  for (let i = 0; i < data.alignments.length; i++) {
    const alignment = data.alignments[i];
    const mapping = sentenceMapping[i];
    const para = updatedTranslations.get(mapping.paraIndex);
    if (para) {
      const sentence = para.sentences[mapping.sentenceIndex];
      const groups = (alignment.alignment_groups ?? []).map(g => {
        if (!g) return g;
        return {
          ...g,
          pairInfo: g.pairInfo ? new Map(Object.entries(g.pairInfo)) : undefined,
        };
      });
      para.sentences[mapping.sentenceIndex] = {
        ...sentence,
        t4tAlignments: groups as AlignmentGroup[],
      };
    }
  }

  return { translations: updatedTranslations, warnings: data.timing ? [] : [] };
}

/**
 * Detect where main content begins in a book.
 * Sends first paragraphs and TOC labels to the LLM endpoint.
 * Returns 0 if detection fails (graceful fallback).
 */
export async function detectContentStart(
  paragraphs: { index: number; text: string; elementType?: string }[],
  tocLabels: string[]
): Promise<{ contentStartIndex: number; label: string }> {
  const body = {
    paragraphs: paragraphs.map(p => ({
      index: p.index,
      text: p.text,
      element_type: p.elementType ?? 'paragraph'
    })),
    toc_labels: tocLabels
  };

  try {
    const response = await fetch(`${API_BASE}/detect-content-start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });

    if (!response.ok) {
      console.warn('Content start detection failed:', response.status);
      return { contentStartIndex: 0, label: '' };
    }

    const data = await response.json();
    return {
      contentStartIndex: data.content_start_index ?? 0,
      label: data.label ?? ''
    };
  } catch (error) {
    console.warn('Content start detection error:', error);
    return { contentStartIndex: 0, label: '' };
  }
}
