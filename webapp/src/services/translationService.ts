/**
 * Translation Service - API client for the server
 */

import type {
  TranslateParagraphRequest,
  TranslateParagraphResponse,
  SplitSentencesRequest,
  SplitSentencesResponse,
  ParagraphTranslation,
  SentenceTranslation
} from '@/types/translation';
import { convertSimAlignToGroups } from '@/lib/alignmentUtils';

const API_BASE = 'http://localhost:8000';

/**
 * Translate a paragraph using the server's /translate-paragraph endpoint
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

  return {
    sentences,
    translatedAt: Date.now()
  };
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
 * Translate multiple paragraphs at once (whole page batch translation)
 *
 * Pipeline:
 * 1. Collect paragraphs up to MAX_WORDS limit
 * 2. Join with newlines and send as single request
 * 3. Server uses spaCy to split sentences, translates via Azure+Groq
 * 4. Match returned sentences back to original paragraphs
 *
 * @param paragraphs Array of paragraph texts
 * @param sourceLang Source language code
 * @param targetLang Target language code
 * @returns Map of paragraph index -> ParagraphTranslation
 */
export async function translatePage(
  paragraphs: { index: number; text: string }[],
  sourceLang: string,
  targetLang: string
): Promise<Map<number, ParagraphTranslation>> {
  const results = new Map<number, ParagraphTranslation>();

  if (paragraphs.length === 0) return results;

  // Collect paragraphs up to word limit
  let totalWords = 0;
  const includedParagraphs: { index: number; text: string }[] = [];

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

  for (const para of includedParagraphs) {
    const start = combinedText.length;
    combinedText += para.text;
    const end = combinedText.length;
    paragraphRanges.push({ index: para.index, start, end });
    combinedText += '\n\n'; // Add separator (not included in range)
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

  for (const sentence of translation.sentences) {
    // Find position of this sentence in the combined text
    const sentencePos = combinedText.indexOf(sentence.original);

    if (sentencePos === -1) {
      // Sentence not found exactly - try case-insensitive search
      const lowerCombined = combinedText.toLowerCase();
      const lowerSentence = sentence.original.toLowerCase();
      const lowerPos = lowerCombined.indexOf(lowerSentence);

      if (lowerPos !== -1) {
        // Found case-insensitively, find which paragraph it belongs to
        for (const range of paragraphRanges) {
          if (lowerPos >= range.start && lowerPos < range.end) {
            paragraphSentences.get(range.index)!.push(sentence);
            break;
          }
        }
      }
      continue;
    }

    // Find which paragraph contains this position
    for (const range of paragraphRanges) {
      if (sentencePos >= range.start && sentencePos < range.end) {
        paragraphSentences.get(range.index)!.push(sentence);
        break;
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
