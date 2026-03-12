export interface AlignmentPair {
  src: number;
  tgt: number;
}

export interface AlignmentResult {
  pairs: AlignmentPair[];
  raw: string;
  usage?: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
    reasoning_tokens?: number;
  };
}

export interface TestCase {
  name: string;
  source: string;
  translation: string;
  srcTokens: string[];
  tgtTokens: string[];
  sourceLang: string;
  notes?: string;
}

export interface ApproachResult {
  approach: string;
  result: AlignmentResult;
  durationMs: number;
  model: string;
}
