import { callLLM, type ModelKey, type ReasoningEffort, type LLMResponse } from './llm';
import { buildSinglePrompt, buildBatchedPrompt, type PromptVersion } from './prompt';
import type { ExpressionGroup, DetectionResult } from './types';

export interface TokenUsage {
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
}

/** Parse LLM output for a single sentence into ExpressionGroups */
export function parseDetectionOutput(raw: string): ExpressionGroup[] {
  if (raw.trim().toUpperCase() === 'NONE') return [];

  const groups: ExpressionGroup[] = [];
  for (const line of raw.split('\n')) {
    const match = line.match(/^\[([^\]]+)\]\s+(.+?)\s+\((.+)\)\s*$/);
    if (!match) continue;

    const indices = match[1].split(',').map(s => parseInt(s.trim(), 10)).filter(n => !isNaN(n));
    const text = match[2].trim();
    const annotation = match[3].trim();

    if (indices.length >= 2) {
      groups.push({ indices, text, annotation });
    }
  }
  return groups;
}

/** Parse batched LLM output into per-sentence results */
export function parseBatchedOutput(raw: string, sentenceCount: number): ExpressionGroup[][] {
  const results: ExpressionGroup[][] = Array.from({ length: sentenceCount }, () => []);

  let currentSentence = -1;
  for (const line of raw.split('\n')) {
    const sentenceMatch = line.match(/^Sentence\s+(\d+):/i);
    if (sentenceMatch) {
      currentSentence = parseInt(sentenceMatch[1], 10) - 1; // 0-indexed
      continue;
    }
    if (currentSentence < 0 || currentSentence >= sentenceCount) continue;

    const match = line.match(/^\[([^\]]+)\]\s+(.+?)\s+\((.+)\)\s*$/);
    if (!match) continue;

    const indices = match[1].split(',').map(s => parseInt(s.trim(), 10)).filter(n => !isNaN(n));
    const text = match[2].trim();
    const annotation = match[3].trim();

    if (indices.length >= 2) {
      results[currentSentence].push({ indices, text, annotation });
    }
  }

  return results;
}

/** Detect expressions in a single sentence */
export async function detectSingle(
  tokens: string[],
  lang: string,
  model: ModelKey = 'gpt-oss-120b',
  promptVersion: PromptVersion = 'v5',
  reasoning: ReasoningEffort = 'none',
  translation?: string,
): Promise<{ expressions: ExpressionGroup[]; raw: string; usage: TokenUsage }> {
  const { system, user } = buildSinglePrompt(tokens, lang, promptVersion, translation);
  const resp = await callLLM(system, user, model, reasoning);
  const expressions = parseDetectionOutput(resp.content);
  return { expressions, raw: resp.content, usage: resp.usage };
}

/** Detect expressions in a batch of sentences */
export async function detectBatch(
  sentences: { tokens: string[]; lang: string; id: string }[],
  model: ModelKey = 'gpt-oss-120b',
): Promise<{ expressions: ExpressionGroup[][]; raw: string }> {
  const { system, user } = buildBatchedPrompt(sentences);
  const resp = await callLLM(system, user, model);
  const expressions = parseBatchedOutput(resp.content, sentences.length);
  return { expressions, raw: resp.content };
}
