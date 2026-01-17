export interface ParagraphTranslation {
  sentences: SentenceTranslation[];
  translatedAt: number;
  isPartial?: boolean;  // True if this is Azure-only (no Groq W4W yet)
  timing?: {
    llm_ms: number;
    alignment_ms: number;
    sentence_split_ms: number;
    total_ms: number;
  };
}

export interface SentenceTranslation {
  original: string;
  azure: string;          // Thought-for-thought translation
  groq: string;           // Word-for-word translation
  srcTokens: string[];
  azureTokens: string[];
  groqTokens: string[];
  azureAlignments: AlignmentGroup[];
  groqAlignments: AlignmentGroup[];
}

export interface AlignmentGroup {
  sourceWords: number[];  // Indices into srcTokens
  targetWords: number[];  // Indices into translation tokens
  groupId: number;
  color?: string;
}

export interface RawAlignment {
  fwd: [number, number][];  // Forward alignments [src, tgt]
  rev: [number, number][];  // Reverse alignments [src, tgt]
  sim_matrix?: number[][];  // Similarity matrix (optional)
}

// API request/response types
export interface TranslateParagraphRequest {
  text: string;
  source_lang: string;
  target_lang: string;
}

export interface TimingInfo {
  llm_ms: number;           // LLM API call time
  alignment_ms: number;     // SimAlign time
  sentence_split_ms: number; // spaCy sentence splitting
  total_ms: number;         // Total processing time
}

export interface TranslateParagraphResponse {
  sentences: Array<{
    original: string;
    azure: string;
    groq: string;
    src_tokens: string[];
    azure_tokens: string[];
    groq_tokens: string[];
    azure_alignments: RawAlignment;
    groq_alignments: RawAlignment;
  }>;
  timing?: TimingInfo;
}

export interface SplitSentencesRequest {
  text: string;
  language: string;
}

export interface SplitSentencesResponse {
  sentences: string[];
}

import type { ElementType } from './book';

// Flattened sentence for grid layout (one row per sentence pair)
export interface FlattenedSentence {
  globalIdx: number;              // Unique index for React key
  paragraphIdx: number;           // Original paragraph index
  localSentenceIdx: number;       // Index within paragraph
  sentence: SentenceTranslation | null;
  originalText?: string;          // Fallback if no translation yet
  isFirstInParagraph: boolean;    // For visual paragraph breaks
  isLastInParagraph: boolean;
  elementType?: ElementType;      // Element type (heading, paragraph, etc.)
  headingLevel?: number;          // 1-6 for h1-h6 elements
}
