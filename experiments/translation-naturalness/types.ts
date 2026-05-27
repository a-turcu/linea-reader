export interface TestCase {
  id: string;
  word: string;
  sentence: string;
  sourceLang: string;
  surface?: string;
  construction?: string;
  notes: string;
}

export interface VariantResult {
  variant: string;
  lemma: string;
  pos: string;
  definition: string;
  example: string;
  clozeEn: string;
  l1: string;
  raw: string;
  usage: { promptTokens: number; completionTokens: number; totalTokens: number };
  naturalnessRating?: number; // 1-5 after human review
  issues: string[];
}

export interface ExperimentResult {
  testCase: TestCase;
  results: VariantResult[];
}
