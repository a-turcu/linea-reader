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
    azure_alignments: RawAlignment;  // Now includes graded field
    groq_alignments: RawAlignment;   // Now includes graded field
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

// Flattened sentence for grid layout (one row per sentence pair)
export interface FlattenedSentence {
  globalIdx: number;              // Unique index for React key
  paragraphIdx: number;           // Original paragraph index
  localSentenceIdx: number;       // Index within paragraph
  sentence: SentenceTranslation | null;
  originalText?: string;          // Fallback if no translation yet
  isFirstInParagraph: boolean;    // For visual paragraph breaks
  isLastInParagraph: boolean;
}
