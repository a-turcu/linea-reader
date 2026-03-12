import { callGroq, type ModelKey, type ReasoningEffort } from '../groq';
import type { AlignmentResult, TestCase } from '../types';

const SYSTEM_PROMPT = `You are a word alignment tool for language learning. Given source and target sentences with their tokens, output word-to-word mappings.

Rules:
- Output one mapping per line: source_word -> target_word
- For multi-word alignments, use commas: source_word1, source_word2 -> target_word
- Or: source_word -> target_word1, target_word2
- If a word has no alignment, skip it (don't include it)
- For idioms, align what you can and skip the rest
- Use the EXACT words as given (don't modify them)

Example:
Source: Ik eet brood
Target: I eat bread

Ik -> I
eet -> eat
brood -> bread

Example with compound:
Source: Ho mangiato una mela
Target: I ate an apple

Ho, mangiato -> I, ate
una -> an
mela -> apple`;

function buildUserPrompt(tc: TestCase): string {
  return `Align these words:
Source (${tc.sourceLang}): ${tc.srcTokens.join(' ')}
Target (en): ${tc.tgtTokens.join(' ')}`;
}

function resolveIndex(word: string, tokens: string[], usedIndices: Set<number>): number {
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i] === word && !usedIndices.has(i)) return i;
  }
  const lower = word.toLowerCase();
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].toLowerCase() === lower && !usedIndices.has(i)) return i;
  }
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].toLowerCase() === lower) return i;
  }
  return -1;
}

export async function run(tc: TestCase, model: ModelKey, reasoning: ReasoningEffort = 'none'): Promise<AlignmentResult> {
  const resp = await callGroq(SYSTEM_PROMPT, buildUserPrompt(tc), model, reasoning);

  const pairs: { src: number; tgt: number }[] = [];
  const usedSrc = new Set<number>();
  const usedTgt = new Set<number>();

  for (const line of resp.content.split('\n')) {
    const arrowMatch = line.match(/^(.+?)\s*->\s*(.+)$/);
    if (!arrowMatch) continue;

    const srcWords = arrowMatch[1].split(',').map(w => w.trim()).filter(Boolean);
    const tgtWords = arrowMatch[2].split(',').map(w => w.trim()).filter(Boolean);

    const srcIndices: number[] = [];
    const tgtIndices: number[] = [];

    for (const w of srcWords) {
      const idx = resolveIndex(w, tc.srcTokens, usedSrc);
      if (idx >= 0) { srcIndices.push(idx); usedSrc.add(idx); }
    }
    for (const w of tgtWords) {
      const idx = resolveIndex(w, tc.tgtTokens, usedTgt);
      if (idx >= 0) { tgtIndices.push(idx); usedTgt.add(idx); }
    }

    for (const s of srcIndices) {
      for (const t of tgtIndices) {
        pairs.push({ src: s, tgt: t });
      }
    }
  }

  return { pairs, raw: resp.content, usage: resp.usage };
}
