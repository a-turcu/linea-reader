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

  // Join all paragraph texts with double newline
  const combinedText = includedParagraphs.map(p => p.text).join('\n\n');

  // Call the server's translate-paragraph endpoint
  const translation = await translateParagraph(combinedText, sourceLang, targetLang);

  // Match sentences back to paragraphs
  // Each sentence's original text should be found within one paragraph
  for (const para of includedParagraphs) {
    const paraLower = para.text.toLowerCase();
    const matchingSentences: SentenceTranslation[] = [];

    for (const sentence of translation.sentences) {
      const sentLower = sentence.original.toLowerCase();
      // Check if this sentence is contained in this paragraph
      if (paraLower.includes(sentLower) || sentLower.includes(paraLower.substring(0, 50))) {
        matchingSentences.push(sentence);
      }
    }

    // If we found matching sentences, create translation for this paragraph
    if (matchingSentences.length > 0) {
      results.set(para.index, {
        sentences: matchingSentences,
        translatedAt: Date.now()
      });
    }
  }

  // For any paragraphs that didn't get matches, try fuzzy matching
  for (const para of includedParagraphs) {
    if (!results.has(para.index)) {
      // Find sentences that might belong to this paragraph using word overlap
      const paraWords = new Set(para.text.toLowerCase().split(/\s+/));
      const matchingSentences: SentenceTranslation[] = [];

      for (const sentence of translation.sentences) {
        const sentWords = sentence.original.toLowerCase().split(/\s+/);
        const overlap = sentWords.filter(w => paraWords.has(w)).length;
        const overlapRatio = overlap / sentWords.length;

        if (overlapRatio > 0.5) {
          matchingSentences.push(sentence);
        }
      }

      if (matchingSentences.length > 0) {
        results.set(para.index, {
          sentences: matchingSentences,
          translatedAt: Date.now()
        });
      }
    }
  }

  return results;
}
