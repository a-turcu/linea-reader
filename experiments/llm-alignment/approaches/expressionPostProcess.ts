import { callGroq, type ModelKey, type ReasoningEffort } from '../groq';
import type { AlignmentPair, AlignmentResult, TestCase } from '../types';
import * as wordMapping from './wordMapping';
import type { Expression } from './expressionAware';

// ── Step 1: Run baseline alignment (word-mapping) ──
// (imported from wordMapping)

// ── Step 2: Detect expressions in both source and translation ──

const EXPRESSION_DETECTION_PROMPT = `You are a linguistic analysis tool. Given a source sentence and its English translation, identify multi-word expressions in BOTH sentences that function as single semantic units.

Types to detect:
- Separable verbs: "bel...op" (opbellen = to call)
- Compound tenses: "heb...gelezen" (perfect tense of lezen), "had been thinking"
- Idioms: "de hand in eigen boezem steken", "can't wait"
- Fixed expressions: "non vedo l'ora", "woke up"
- Phrasal verbs: "woke up", "looking at", "picked up"
- Contractions that span meaning: "didn't" = did + not

Rules:
- Output two sections: SOURCE EXPRESSIONS and TARGET EXPRESSIONS
- Format: word1, word2, ... = meaning
- Use the EXACT words as given (don't modify them)
- Only include genuine multi-word expressions, not regular word-by-word translations
- If no expressions in a section, write: NONE

Example:
Source (nl): Ik bel je morgen op
Target (en): I will call you tomorrow

SOURCE EXPRESSIONS:
bel, op = to call (separable verb: opbellen)

TARGET EXPRESSIONS:
NONE

Example:
Source (it): Mi sono svegliato presto stamattina
Target (en): I woke up early this morning

SOURCE EXPRESSIONS:
Mi, sono, svegliato = I woke up (reflexive + compound tense)

TARGET EXPRESSIONS:
woke, up = to wake up (phrasal verb)`;

function buildDetectionPrompt(tc: TestCase): string {
  const srcTokenList = tc.srcTokens.map(t => `[${t}]`).join(' ');
  const tgtTokenList = tc.tgtTokens.map(t => `[${t}]`).join(' ');
  return `Find multi-word expressions in both sentences:
Source (${tc.sourceLang}): ${tc.srcTokens.join(' ')}
Source tokens: ${srcTokenList}
Target (en): ${tc.tgtTokens.join(' ')}
Target tokens: ${tgtTokenList}`;
}

function parseExpressionsFromSection(
  lines: string[],
  tokens: string[],
  side: 'source' | 'target',
): Expression[] {
  const expressions: Expression[] = [];

  for (const line of lines) {
    const match = line.match(/^(.+?)\s*=\s*(.+)$/);
    if (!match) continue;

    const words = match[1].split(',').map(w => w.trim()).filter(Boolean);
    const meaning = match[2].trim();

    const indices: number[] = [];
    const claimed = new Set<number>();
    for (const word of words) {
      const lower = word.toLowerCase();
      let idx = -1;
      for (let i = 0; i < tokens.length; i++) {
        if (!claimed.has(i) && tokens[i] === word) { idx = i; break; }
      }
      if (idx === -1) {
        for (let i = 0; i < tokens.length; i++) {
          if (!claimed.has(i) && tokens[i].toLowerCase() === lower) { idx = i; break; }
        }
      }
      if (idx >= 0) {
        indices.push(idx);
        claimed.add(idx);
      }
    }

    if (indices.length >= 2) {
      expressions.push({ words, meaning, indices, side });
    }
  }

  return expressions;
}

function parseAllExpressions(content: string, tc: TestCase): Expression[] {
  const lines = content.split('\n');
  const srcStart = lines.findIndex(l => /source\s*expressions/i.test(l));
  const tgtStart = lines.findIndex(l => /target\s*expressions/i.test(l));

  const srcLines = srcStart >= 0 && tgtStart >= 0
    ? lines.slice(srcStart + 1, tgtStart)
    : srcStart >= 0 ? lines.slice(srcStart + 1) : [];
  const tgtLines = tgtStart >= 0
    ? lines.slice(tgtStart + 1)
    : [];

  return [
    ...parseExpressionsFromSection(srcLines, tc.srcTokens, 'source'),
    ...parseExpressionsFromSection(tgtLines, tc.tgtTokens, 'target'),
  ];
}

// ── Step 3: Post-process alignment using expression knowledge ──

function postProcessAlignment(
  pairs: AlignmentPair[],
  expressions: Expression[],
  tc: TestCase,
): { pairs: AlignmentPair[]; fixes: string[] } {
  const pairSet = new Set(pairs.map(p => `${p.src}-${p.tgt}`));
  const newPairs = [...pairs];
  const fixes: string[] = [];

  // Build lookup maps
  const srcToTgt = new Map<number, Set<number>>();
  const tgtToSrc = new Map<number, Set<number>>();
  for (const p of pairs) {
    if (!srcToTgt.has(p.src)) srcToTgt.set(p.src, new Set());
    srcToTgt.get(p.src)!.add(p.tgt);
    if (!tgtToSrc.has(p.tgt)) tgtToSrc.set(p.tgt, new Set());
    tgtToSrc.get(p.tgt)!.add(p.src);
  }

  const srcExprs = expressions.filter(e => e.side === 'source');
  const tgtExprs = expressions.filter(e => e.side === 'target');

  // Fix 1: Source expression propagation
  // If some words in a source expression are aligned but others aren't,
  // propagate alignments to the unaligned words.
  for (const expr of srcExprs) {
    const alignedTargets = new Set<number>();
    const unalignedSrcIndices: number[] = [];

    for (const srcIdx of expr.indices) {
      const targets = srcToTgt.get(srcIdx);
      if (targets && targets.size > 0) {
        for (const t of targets) alignedTargets.add(t);
      } else {
        unalignedSrcIndices.push(srcIdx);
      }
    }

    // If we have both aligned and unaligned source words in the expression
    if (unalignedSrcIndices.length > 0 && alignedTargets.size > 0) {
      for (const srcIdx of unalignedSrcIndices) {
        for (const tgtIdx of alignedTargets) {
          const key = `${srcIdx}-${tgtIdx}`;
          if (!pairSet.has(key)) {
            newPairs.push({ src: srcIdx, tgt: tgtIdx });
            pairSet.add(key);
            fixes.push(`src-propagate: ${tc.srcTokens[srcIdx]}[${srcIdx}] → ${tc.tgtTokens[tgtIdx]}[${tgtIdx}] (from expression "${expr.words.join(' ')}")`);
          }
        }
      }
    }
  }

  // Fix 2: Target expression propagation
  // If some words in a target expression are aligned but others aren't,
  // propagate alignments to the unaligned target words.
  for (const expr of tgtExprs) {
    const alignedSources = new Set<number>();
    const unalignedTgtIndices: number[] = [];

    for (const tgtIdx of expr.indices) {
      const sources = tgtToSrc.get(tgtIdx);
      if (sources && sources.size > 0) {
        for (const s of sources) alignedSources.add(s);
      } else {
        unalignedTgtIndices.push(tgtIdx);
      }
    }

    if (unalignedTgtIndices.length > 0 && alignedSources.size > 0) {
      for (const tgtIdx of unalignedTgtIndices) {
        for (const srcIdx of alignedSources) {
          const key = `${srcIdx}-${tgtIdx}`;
          if (!pairSet.has(key)) {
            newPairs.push({ src: srcIdx, tgt: tgtIdx });
            pairSet.add(key);
            fixes.push(`tgt-propagate: ${tc.srcTokens[srcIdx]}[${srcIdx}] → ${tc.tgtTokens[tgtIdx]}[${tgtIdx}] (from expression "${expr.words.join(' ')}")`);
          }
        }
      }
    }
  }

  // Fix 3: Cross-expression linking
  // If a source expression and target expression share meaning, ensure
  // they're linked (at least partially).
  for (const srcExpr of srcExprs) {
    for (const tgtExpr of tgtExprs) {
      // Check if any word in the source expression already links to
      // any word in the target expression
      let hasLink = false;
      for (const s of srcExpr.indices) {
        for (const t of tgtExpr.indices) {
          if (pairSet.has(`${s}-${t}`)) { hasLink = true; break; }
        }
        if (hasLink) break;
      }

      // If no link exists, check if meanings overlap and add a link
      if (!hasLink) {
        const srcMeaning = srcExpr.meaning.toLowerCase();
        const tgtMeaning = tgtExpr.meaning.toLowerCase();
        // Simple overlap check: do the meanings share significant words?
        const srcWords = srcMeaning.split(/\W+/).filter(w => w.length > 2);
        const tgtWords = tgtMeaning.split(/\W+/).filter(w => w.length > 2);
        const overlap = srcWords.some(w => tgtWords.includes(w));

        if (overlap) {
          // Link first src to first tgt as a minimal bridge
          const s = srcExpr.indices[0];
          const t = tgtExpr.indices[0];
          const key = `${s}-${t}`;
          if (!pairSet.has(key)) {
            newPairs.push({ src: s, tgt: t });
            pairSet.add(key);
            fixes.push(`cross-link: ${tc.srcTokens[s]}[${s}] → ${tc.tgtTokens[t]}[${t}] (expression meaning overlap)`);
          }
        }
      }
    }
  }

  return { pairs: newPairs, fixes };
}

// ── Public API ──

export interface PostProcessResult extends AlignmentResult {
  expressions: Expression[];
  detectionRaw: string;
  baselinePairs: AlignmentPair[];
  fixes: string[];
  detectionUsage?: AlignmentResult['usage'];
  baselineUsage?: AlignmentResult['usage'];
}

export async function run(
  tc: TestCase,
  model: ModelKey,
  reasoning: ReasoningEffort = 'none',
): Promise<PostProcessResult> {
  // Step 1 + Step 2 in parallel: baseline alignment and expression detection
  const [baselineResult, detectionResp] = await Promise.all([
    wordMapping.run(tc, model, reasoning),
    callGroq(
      EXPRESSION_DETECTION_PROMPT,
      buildDetectionPrompt(tc),
      model,
      reasoning,
    ),
  ]);

  const expressions = parseAllExpressions(detectionResp.content, tc);

  // Step 3: Post-process
  const { pairs, fixes } = postProcessAlignment(baselineResult.pairs, expressions, tc);

  // Combine usage
  const combinedUsage = {
    prompt_tokens: (baselineResult.usage?.prompt_tokens ?? 0) + detectionResp.usage.prompt_tokens,
    completion_tokens: (baselineResult.usage?.completion_tokens ?? 0) + detectionResp.usage.completion_tokens,
    total_tokens: (baselineResult.usage?.total_tokens ?? 0) + detectionResp.usage.total_tokens,
    reasoning_tokens: (((baselineResult.usage?.reasoning_tokens ?? 0) + (detectionResp.usage.reasoning_tokens ?? 0)) || undefined),
  };

  return {
    pairs,
    raw: baselineResult.raw,
    usage: combinedUsage,
    expressions,
    detectionRaw: detectionResp.content,
    baselinePairs: baselineResult.pairs,
    fixes,
    detectionUsage: detectionResp.usage,
    baselineUsage: baselineResult.usage,
  };
}
