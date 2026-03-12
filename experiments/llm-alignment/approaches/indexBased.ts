import { callGroq, type ModelKey, type ReasoningEffort } from '../groq';
import type { AlignmentResult, TestCase } from '../types';

const SYSTEM_PROMPT = `You are a word alignment tool for language learning. Given numbered source tokens and numbered target tokens, output which source token indices align to which target token indices.

Rules:
- Output ONLY a JSON array of [sourceIndex, targetIndex] pairs
- Indices are 0-based
- One source token can align to multiple target tokens (and vice versa)
- Some tokens may have no alignment (articles, particles that don't map)
- For idioms, align the core meaning-bearing words where possible
- For compound words that split into multiple target words, create one pair per target word

Example:
Source: 0:Ik 1:eet 2:brood
Target: 0:I 1:eat 2:bread
Output: [[0,0],[1,1],[2,2]]

Example with many-to-one:
Source: 0:Ho 1:mangiato 2:una 3:mela
Target: 0:I 1:ate 2:an 3:apple
Output: [[0,0],[0,1],[1,1],[2,2],[3,3]]`;

function buildUserPrompt(tc: TestCase): string {
  const srcLabeled = tc.srcTokens.map((t, i) => `${i}:${t}`).join(' ');
  const tgtLabeled = tc.tgtTokens.map((t, i) => `${i}:${t}`).join(' ');
  return `Align these tokens:
Source (${tc.sourceLang}): ${srcLabeled}
Target (en): ${tgtLabeled}
Output:`;
}

export async function run(tc: TestCase, model: ModelKey, reasoning: ReasoningEffort = 'none'): Promise<AlignmentResult> {
  const resp = await callGroq(SYSTEM_PROMPT, buildUserPrompt(tc), model, reasoning);

  // Parse JSON array from response
  const jsonMatch = resp.content.match(/\[[\s\S]*\]/);
  if (!jsonMatch) {
    return { pairs: [], raw: resp.content, usage: resp.usage };
  }

  try {
    const parsed: number[][] = JSON.parse(jsonMatch[0]);
    const pairs = parsed
      .filter(p => Array.isArray(p) && p.length === 2)
      .map(([src, tgt]) => ({ src, tgt }));
    return { pairs, raw: resp.content, usage: resp.usage };
  } catch {
    return { pairs: [], raw: resp.content, usage: resp.usage };
  }
}
