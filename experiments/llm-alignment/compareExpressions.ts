/**
 * Compare three alignment approaches, all using gpt-oss-120b:
 *   1. Baseline word-mapping (single LLM call)
 *   2. Expression-context: detect expressions in src+tgt, then align with context (2 sequential LLM calls)
 *   3. Expression-postprocess: baseline alignment + expression detection in parallel, then fix gaps (2 parallel LLM calls)
 *
 * SimAlign is used as ground truth when available.
 *
 * Usage: npx tsx experiments/llm-alignment/compareExpressions.ts
 *        npx tsx experiments/llm-alignment/compareExpressions.ts "Separable"
 *        npx tsx experiments/llm-alignment/compareExpressions.ts --no-simalign
 */

import { testCases } from './testCases';
import type { TestCase, AlignmentPair } from './types';
import type { ReasoningEffort } from './groq';
import * as wordMapping from './approaches/wordMapping';
import * as expressionAware from './approaches/expressionAware';
import * as expressionPostProcess from './approaches/expressionPostProcess';
import type { Expression } from './approaches/expressionAware';

const SIMALIGN_URL = 'http://localhost:8000';

interface RunResult {
  label: string;
  pairs: AlignmentPair[];
  durationMs: number;
  expressions?: Expression[];
  fixes?: string[];
  usage?: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
    reasoning_tokens?: number;
  };
}

// ── SimAlign ──
async function runSimAlign(tc: TestCase): Promise<RunResult> {
  const start = performance.now();
  const resp = await fetch(`${SIMALIGN_URL}/align`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ src_words: tc.srcTokens, trg_words: tc.tgtTokens }),
  });
  if (!resp.ok) throw new Error(`SimAlign error ${resp.status}: ${await resp.text()}`);
  const data = await resp.json();
  const pairs: AlignmentPair[] = (data.primary ?? data.fwd ?? [])
    .map(([src, tgt]: [number, number]) => ({ src, tgt }));
  return { label: 'SimAlign', pairs, durationMs: performance.now() - start };
}

// ── Metrics ──
function pairSet(pairs: AlignmentPair[]): Set<string> {
  return new Set(pairs.map(p => `${p.src}-${p.tgt}`));
}

function computeMetrics(pred: AlignmentPair[], ref: AlignmentPair[]) {
  const predSet = pairSet(pred);
  const refSet = pairSet(ref);
  let tp = 0;
  for (const p of predSet) if (refSet.has(p)) tp++;
  const precision = predSet.size > 0 ? tp / predSet.size : 0;
  const recall = refSet.size > 0 ? tp / refSet.size : 0;
  const f1 = precision + recall > 0 ? 2 * precision * recall / (precision + recall) : 0;
  return { precision, recall, f1 };
}

function formatAlignment(pairs: AlignmentPair[], tc: TestCase): string {
  if (pairs.length === 0) return '    (no alignments)';
  const bySource = new Map<number, number[]>();
  for (const p of pairs) {
    if (!bySource.has(p.src)) bySource.set(p.src, []);
    bySource.get(p.src)!.push(p.tgt);
  }
  const lines: string[] = [];
  for (const [srcIdx, tgtIndices] of [...bySource].sort((a, b) => a[0] - b[0])) {
    const srcWord = tc.srcTokens[srcIdx] ?? `?${srcIdx}`;
    const tgtWords = [...new Set(tgtIndices)].sort((a, b) => a - b)
      .map(i => tc.tgtTokens[i] ?? `?${i}`).join(', ');
    lines.push(`    ${srcWord} → ${tgtWords}`);
  }
  return lines.join('\n');
}

function formatExpressions(expressions: Expression[]): string {
  if (expressions.length === 0) return '    (none)';
  return expressions.map(e => {
    const tag = e.side === 'source' ? 'SRC' : 'TGT';
    return `    [${tag}] "${e.words.join(' ... ')}" = ${e.meaning}`;
  }).join('\n');
}

// ── Main ──
async function main() {
  const args = process.argv.slice(2);
  const filterName = args.find(a => !a.startsWith('--'));
  const skipSimAlign = args.includes('--no-simalign');
  const reasoning: ReasoningEffort = 'none';

  const cases = filterName
    ? testCases.filter(tc => tc.name.toLowerCase().includes(filterName.toLowerCase()))
    : testCases;

  if (cases.length === 0) {
    console.log('No matching test cases. Available:');
    testCases.forEach(tc => console.log(`  - ${tc.name}`));
    return;
  }

  let hasSimAlign = false;
  if (!skipSimAlign) {
    try {
      const health = await fetch(`${SIMALIGN_URL}/health`);
      if (health.ok) { hasSimAlign = true; console.log('SimAlign server: connected'); }
    } catch {
      console.log('SimAlign server: not available (running without ground truth)');
    }
  }

  console.log(`\n╔══════════════════════════════════════════════════════════════════════════╗`);
  console.log(`║  Baseline vs Expression-Context vs Expression-PostProcess              ║`);
  console.log(`║  Model: gpt-oss-120b, reasoning: ${reasoning}, ${cases.length} test case(s)${' '.repeat(25)}║`);
  console.log(`╚══════════════════════════════════════════════════════════════════════════╝\n`);

  type Method = 'baseline' | 'expr-ctx' | 'expr-post';
  const methodNames: Record<Method, string> = {
    'baseline': 'Baseline',
    'expr-ctx': 'Expr-Context',
    'expr-post': 'Expr-PostProcess',
  };

  const totals: Record<Method, { f1Sum: number; calls: number; duration: number; promptTok: number; complTok: number }> = {
    'baseline': { f1Sum: 0, calls: 0, duration: 0, promptTok: 0, complTok: 0 },
    'expr-ctx': { f1Sum: 0, calls: 0, duration: 0, promptTok: 0, complTok: 0 },
    'expr-post': { f1Sum: 0, calls: 0, duration: 0, promptTok: 0, complTok: 0 },
  };

  const wins: Record<Method, number> = { 'baseline': 0, 'expr-ctx': 0, 'expr-post': 0 };
  let ties = 0;

  for (const tc of cases) {
    console.log(`━━━ ${tc.name} ━━━`);
    console.log(`  src: ${tc.srcTokens.join(' ')}`);
    console.log(`  tgt: ${tc.tgtTokens.join(' ')}`);
    if (tc.notes) console.log(`  note: ${tc.notes}`);
    console.log();

    // SimAlign reference
    let refPairs: AlignmentPair[] | null = null;
    if (hasSimAlign) {
      try {
        const sim = await runSimAlign(tc);
        refPairs = sim.pairs;
        console.log(`  ┌─ SimAlign (${Math.round(sim.durationMs)}ms, ${sim.pairs.length} pairs) [REF]`);
        console.log(formatAlignment(sim.pairs, tc));
        console.log();
      } catch (e: any) {
        console.log(`  SimAlign: ERROR - ${e.message}\n`);
      }
    }

    // Run all three — baseline is needed first for expr-post, but expr-ctx is independent
    // Run baseline first, then expr-ctx and expr-post in parallel
    let baselineRes: RunResult | null = null;
    let exprCtxRes: RunResult | null = null;
    let exprPostRes: RunResult | null = null;

    // Baseline
    try {
      const start = performance.now();
      const r = await wordMapping.run(tc, 'gpt-oss-120b', reasoning);
      baselineRes = { label: 'Baseline', pairs: r.pairs, durationMs: performance.now() - start, usage: r.usage };
    } catch (e: any) {
      console.log(`  Baseline: ERROR - ${e.message}\n`);
    }

    // expr-ctx and expr-post in parallel
    const [ctxResult, postResult] = await Promise.allSettled([
      (async () => {
        const start = performance.now();
        const r = await expressionAware.run(tc, 'gpt-oss-120b', reasoning);
        return {
          label: 'Expr-Context',
          pairs: r.pairs,
          durationMs: performance.now() - start,
          expressions: r.expressions,
          usage: r.usage,
        } as RunResult;
      })(),
      (async () => {
        const start = performance.now();
        const r = await expressionPostProcess.run(tc, 'gpt-oss-120b', reasoning);
        return {
          label: 'Expr-PostProcess',
          pairs: r.pairs,
          durationMs: performance.now() - start,
          expressions: r.expressions,
          fixes: r.fixes,
          usage: r.usage,
        } as RunResult;
      })(),
    ]);

    if (ctxResult.status === 'fulfilled') exprCtxRes = ctxResult.value;
    else console.log(`  Expr-Context: ERROR - ${(ctxResult.reason as Error).message}\n`);

    if (postResult.status === 'fulfilled') exprPostRes = postResult.value;
    else console.log(`  Expr-PostProcess: ERROR - ${(postResult.reason as Error).message}\n`);

    // Display results
    const results: [Method, RunResult | null][] = [
      ['baseline', baselineRes],
      ['expr-ctx', exprCtxRes],
      ['expr-post', exprPostRes],
    ];

    // Show detected expressions (from whichever approach has them)
    const exprs = exprCtxRes?.expressions ?? exprPostRes?.expressions ?? [];
    if (exprs.length > 0) {
      console.log(`  ┌─ Detected expressions:`);
      console.log(formatExpressions(exprs));
      console.log();
    }

    const f1s: Record<Method, number> = { 'baseline': 0, 'expr-ctx': 0, 'expr-post': 0 };

    for (const [method, res] of results) {
      if (!res) continue;
      const ms = Math.round(res.durationMs);
      const tok = res.usage ? `${res.usage.prompt_tokens}+${res.usage.completion_tokens}tok` : '';
      console.log(`  ┌─ ${res.label} (${ms}ms, ${res.pairs.length} pairs) ${tok}`);
      console.log(formatAlignment(res.pairs, tc));

      if (refPairs) {
        const m = computeMetrics(res.pairs, refPairs);
        f1s[method] = m.f1;
        console.log(`    F1=${m.f1.toFixed(2)} P=${m.precision.toFixed(2)} R=${m.recall.toFixed(2)}`);
      }

      if (res.fixes && res.fixes.length > 0) {
        console.log(`    Fixes applied:`);
        for (const fix of res.fixes) console.log(`      ${fix}`);
      }

      console.log();

      // Accumulate
      const t = totals[method];
      t.calls++;
      t.duration += res.durationMs;
      t.f1Sum += f1s[method];
      if (res.usage) {
        t.promptTok += res.usage.prompt_tokens;
        t.complTok += res.usage.completion_tokens;
      }
    }

    // Determine winner
    if (refPairs) {
      const best = Math.max(f1s['baseline'], f1s['expr-ctx'], f1s['expr-post']);
      const winners = (Object.entries(f1s) as [Method, number][])
        .filter(([, f]) => Math.abs(f - best) < 0.01);
      if (winners.length === 3) {
        console.log(`  → TIE`);
        ties++;
      } else {
        for (const [m] of winners) {
          const others = (Object.entries(f1s) as [Method, number][])
            .filter(([om]) => om !== m);
          const maxOther = Math.max(...others.map(([, f]) => f));
          if (f1s[m] - maxOther >= 0.01) {
            console.log(`  → ${methodNames[m]} WINS (Δ+${(f1s[m] - maxOther).toFixed(2)})`);
            wins[m]++;
          } else {
            ties++;
          }
        }
      }
    }

    console.log('\n');
  }

  // ── Summary ──
  console.log('═══════════════════════════════════════════════════════════════════');
  console.log('SUMMARY');
  console.log('═══════════════════════════════════════════════════════════════════\n');

  if (hasSimAlign) {
    console.log(`Wins:  Baseline ${wins['baseline']}  |  Expr-Context ${wins['expr-ctx']}  |  Expr-PostProcess ${wins['expr-post']}  |  Tie ${ties}\n`);
  }

  console.log(
    'Method'.padEnd(22) +
    'Avg F1'.padStart(8) +
    'Avg ms'.padStart(8) +
    'Prompt'.padStart(8) +
    'Compl'.padStart(8)
  );
  console.log('─'.repeat(54));

  for (const method of ['baseline', 'expr-ctx', 'expr-post'] as Method[]) {
    const t = totals[method];
    if (t.calls === 0) continue;
    const avgF1 = hasSimAlign ? (t.f1Sum / t.calls).toFixed(2) : 'n/a';
    console.log(
      methodNames[method].padEnd(22) +
      avgF1.padStart(8) +
      Math.round(t.duration / t.calls).toString().padStart(8) +
      t.promptTok.toString().padStart(8) +
      t.complTok.toString().padStart(8)
    );
  }
}

main().catch(err => {
  console.error('Fatal:', err);
  process.exit(1);
});
