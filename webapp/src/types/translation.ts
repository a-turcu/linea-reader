export interface ParagraphTranslation {
  sentences: SentenceTranslation[];
  translatedAt: number;
  alignedAt?: number;  // When alignment was completed (if done separately)
  hasIdioms?: boolean; // true after idiom enrichment (Phase 2), false/undefined after align-only (Phase 1)
  timing?: {
    llm_ms: number;
    alignment_ms: number;
    sentence_split_ms: number;
    total_ms: number;
  };
}

export interface SentenceTranslation {
  original: string;
  translation: string;
  srcTokens: string[];
  translationTokens: string[];
  alignments: AlignmentGroup[] | null;  // null if alignment was skipped
}

export interface AlignmentPairInfo {
  score: number;      // Similarity score 0-1
  gap: number;        // Gap between best and second-best
  confident: boolean; // True if gap >= threshold (strong highlight)
}

export interface AlignmentGroup {
  sourceWords: number[];  // Indices into srcTokens
  targetWords: number[];  // Indices into translation tokens
  groupId: number;
  color?: string;
  // Graded alignment: per-pair info with gap-based confidence
  // Key format: "srcIdx-tgtIdx"
  // Optional for backward compat with old cached data
  pairInfo?: Map<string, AlignmentPairInfo>;
  isIdiom?: boolean;  // True if group was created by idiom detection
}

// Graded alignment pair with gap-based confidence
export interface GradedPair {
  src: number;
  tgt: number;
  score: number;      // Similarity score 0-1
  gap: number;        // Gap between best and second-best (higher = more confident)
  confident: boolean; // True if gap >= threshold (strong highlight)
}

export interface RawAlignment {
  fwd: [number, number][];      // Forward alignments [src, tgt] (legacy)
  primary: [number, number][];  // Best alignments from fwd_boost_sel_dep
  sim_matrix?: number[][];      // Similarity matrix (optional)
  graded?: GradedPair[];        // Primary alignments with gap-based confidence
}

// Groq API token usage (returned from all LLM calls)
export interface GroqUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  model: string;
}

// API request/response types
export interface TranslateParagraphRequest {
  text: string;
  source_lang: string;
  target_lang: string;
  book_title?: string;    // For server logging
  page_number?: number;   // For server logging (0-indexed)
  skip_alignment?: boolean;  // Skip alignment for fast translation
  include_usage?: boolean;   // Return token usage in response (for cost tracking)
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
    translation: string;
    src_tokens: string[];
    translation_tokens: string[];
    alignments: RawAlignment | null;  // null if skip_alignment was true
  }>;
  timing?: TimingInfo;
  usage?: GroqUsage;
  warnings?: string[];  // Present when some sentences failed validation/retry
}

// Request/response types for /align-sentences endpoint
export interface SentenceForAlignment {
  original: string;
  translation: string;
  src_tokens: string[];
  tgt_tokens: string[];
}

export interface AlignSentencesRequest {
  sentences: SentenceForAlignment[];
  source_lang: string;
  target_lang: string;
  book_title?: string;    // For server logging
  page_number?: number;   // For server logging (0-indexed)
  skip_idioms?: boolean;  // Skip idiom detection (Phase 1 align-only)
}

// Request/response types for /detect-idioms endpoint (Phase 2)
export interface DetectIdiomsRequest {
  sentences: SentenceForAlignment[];
  source_lang: string;
  alignment_groups: (SerializedAlignmentGroup | null)[][]; // Per-sentence alignment groups from Phase 1
}

export interface DetectIdiomsResponse {
  alignments: {
    original: string;
    alignment_groups: (SerializedAlignmentGroup | null)[];
    idioms?: { indices: number[] }[];
  }[];
  timing?: TimingInfo;
}

export interface SerializedAlignmentGroup {
  sourceWords: number[];
  targetWords: number[];
  groupId: number;
  color?: string;
  pairInfo?: Record<string, AlignmentPairInfo>;
  isIdiom?: boolean;
}

export interface AlignedSentenceResult {
  original: string;
  alignment_groups: (SerializedAlignmentGroup | null)[];
  alignments?: RawAlignment;
  idioms?: { indices: number[] }[];
}

export interface AlignSentencesResponse {
  alignments: AlignedSentenceResult[];
  timing?: TimingInfo;
  warnings?: string[];  // Present when some alignments failed validation/retry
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
