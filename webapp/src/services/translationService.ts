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
