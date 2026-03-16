/** A detected multi-word expression (LLM output, parsed) */
export interface ExpressionGroup {
  indices: number[];
  text: string;         // e.g. "bel...op"
  annotation: string;   // e.g. "separable verb: opbellen"
}

/** Result of expression detection for one sentence */
export interface DetectionResult {
  sentenceId: string;
  lang: string;
  source: string;
  tokens: string[];
  expressions: ExpressionGroup[];
  raw: string;          // raw LLM output
}

/** A gold-set entry with human-verified expressions */
export interface GoldEntry {
  id: string;           // e.g. "nl-001"
  lang: string;
  source: string;
  tokens: string[];
  expressions: GoldExpression[];
}

export interface GoldExpression {
  indices: number[];
  text: string;
  type: string;         // "separable_verb", "idiom", "collocation", etc.
  meaning: string;
}

/** Evaluation metrics */
export interface EvalMetrics {
  precision: number;
  recall: number;
  exactMatches: number;
  totalPredicted: number;
  totalGold: number;
  partialOverDetections: number;
  partialUnderDetections: number;
  relaxedMatches: number;
  relaxedPrecision: number;
  relaxedRecall: number;
  relaxedF1: number;
}

/** A sentence extracted from an EPUB */
export interface ExtractedSentence {
  bookTitle: string;
  lang: string;
  text: string;
  tokens: string[];
  paragraphIndex: number;
}
