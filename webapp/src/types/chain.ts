import type { GroqUsage } from './translation';

export type ChainContent = {
  lemma: string;
  pos: string;
  forms: string;
  definition: string;
  example: string;
  clozeEn: string;
  l1: string;
};

export type ChainRequest = {
  word: string;
  sentence: string;
  sourceLang: string;
  model?: string;
};

export type ChainResponse = ChainContent & {
  usage: GroqUsage;
  costUsd: number;
  latencyMs: number;
  violations: string[];
  retried: boolean;
};
