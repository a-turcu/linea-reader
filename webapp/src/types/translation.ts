export interface GroqUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  model: string;
}
