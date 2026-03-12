import { callGroq, type ModelKey, type ReasoningEffort } from '../groq';
import type { AlignmentResult, TestCase } from '../types';

/**
 * Optimized word-mapping prompt for gpt-oss-120b at low reasoning.
 *
 * Key changes from baseline wordMapping.ts:
 * 1. Bans left-side commas (prevents cross-product blobs)
 * 2. Separate lines for multi-source → same-target (separable verbs)
 * 3. Better examples: separable verb, compound word, clitics
 * 4. Explicit linguistic pattern guidance
 */

const SYSTEM_PROMPT = `You are a word alignment tool for language learning. Given source and target tokens, align each source word to its best target match.

Format:
- One source word per line: source_word -> target_word
- A source word may map to multiple targets: source_word -> target1, target2
- NEVER combine multiple source words with commas on the left of ->
- If two source words map to the same target, write two separate lines
- Skip words with no semantic match
- Use the EXACT words from the input

Patterns to handle:
- Separable verbs (Dutch/German): each part -> the target verb, on separate lines
- Compound words: one source word -> all target equivalents with commas
- Compound tenses: align auxiliary and participle to their respective targets
- Clitics/reflexives: each clitic -> what it semantically represents
- Idioms: align the closest word pairs, skip unmappable words

Example — separable verb (both parts map to same target):
Source (nl): Ik bel je morgen op
Target (en): I will call you tomorrow

Ik -> I
bel -> call
je -> you
morgen -> tomorrow
op -> call

Example — compound word (one source, multiple targets):
Source (nl): De fietsenstalling was vol
Target (en): The bicycle parking area was full

De -> The
fietsenstalling -> bicycle, parking, area
was -> was
vol -> full

Example — compound tense (auxiliary skipped, participle carries meaning):
Source (it): Mi sono svegliato presto stamattina
Target (en): I woke up early this morning

Mi -> I
svegliato -> woke, up
presto -> early
stamattina -> this, morning`;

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
  // Fuzzy: strip apostrophes
  const clean = lower.replace(/['']/g, '');
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].toLowerCase().replace(/['']/g, '') === clean && !usedIndices.has(i)) return i;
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
