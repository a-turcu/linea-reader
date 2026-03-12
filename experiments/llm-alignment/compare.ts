/**
 * Compare SimAlign (server) vs LLM alignment (word-mapping approach)
 * with gpt-oss-120b at none/low/medium/high reasoning effort.
 *
 * Usage: npx tsx experiments/llm-alignment/compare.ts
 */

import { testCases } from './testCases';
import type { TestCase, AlignmentPair } from './types';
import type { ReasoningEffort } from './groq';
import * as wordMapping from './approaches/wordMapping';

const SIMALIGN_URL = 'http://localhost:8000';

// ── Groq pricing (per million tokens) ──
// https://groq.com/pricing
const PRICING = {
  'gpt-oss-120b': {
    input: 0.30,   // $0.30 / M input tokens
    output: 0.50,   // $0.50 / M output tokens (non-reasoning)
    reasoning: 1.50, // $1.50 / M reasoning tokens
  },
};

interface RunResult {
  label: string;
  pairs: AlignmentPair[];
  durationMs: number;
  usage?: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
    reasoning_tokens?: number;
  };
  cost?: number; // USD
}

// ── SimAlign call ──
async function runSimAlign(tc: TestCase): Promise<RunResult> {
  const start = performance.now();
  const resp = await fetch(`${SIMALIGN_URL}/align`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      src_words: tc.srcTokens,
      trg_words: tc.tgtTokens,
    }),
  });

  if (!resp.ok) {
    const err = await resp.text();
    throw new Error(`SimAlign error ${resp.status}: ${err}`);
  }

  const data = await resp.json();
  const durationMs = performance.now() - start;

  // Use primary alignments (fwd_boost_sel_dep method)
  const pairs: AlignmentPair[] = (data.primary ?? data.fwd ?? [])
    .map(([src, tgt]: [number, number]) => ({ src, tgt }));

  return { label: 'SimAlign', pairs, durationMs };
}

// ── LLM alignment call ──
async function runLLM(tc: TestCase, reasoning: ReasoningEffort): Promise<RunResult> {
  const label = reasoning === 'none' ? 'gpt-oss (no reason)' : `gpt-oss (${reasoning})`;
  const start = performance.now();
  const result = await wordMapping.run(tc, 'gpt-oss-120b', reasoning);
  const durationMs = performance.now() - start;

  let cost: number | undefined;
  if (result.usage) {
    const p = PRICING['gpt-oss-120b'];
    const inputCost = (result.usage.prompt_tokens / 1_000_000) * p.input;
    const reasoningTokens = result.usage.reasoning_tokens ?? 0;
    const outputTokens = result.usage.completion_tokens - reasoningTokens;
    const outputCost = (outputTokens / 1_000_000) * p.output;
    const reasoningCost = (reasoningTokens / 1_000_000) * p.reasoning;
    cost = inputCost + outputCost + reasoningCost;
  }

  return { label, pairs: result.pairs, durationMs, usage: result.usage, cost };
}

// ── Comparison metrics ──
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

  return { precision, recall, f1, tp, predCount: predSet.size, refCount: refSet.size };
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

// ── Main ──
async function main() {
  // Check SimAlign server
  try {
    const health = await fetch(`${SIMALIGN_URL}/health`);
    if (!health.ok) throw new Error('not ok');
    console.log('SimAlign server: connected\n');
  } catch {
    console.error('ERROR: SimAlign server not running at', SIMALIGN_URL);
    console.error('Start it with: cd server && uv run python server.py');
    process.exit(1);
  }

  const reasoningLevels: ReasoningEffort[] = ['none', 'low', 'medium', 'high'];

  // Aggregated stats
  const totals: Record<string, {
    duration: number; calls: number;
    promptTokens: number; completionTokens: number; reasoningTokens: number;
    cost: number; f1Sum: number;
  }> = {};

  for (const level of ['SimAlign', ...reasoningLevels]) {
    totals[level] = { duration: 0, calls: 0, promptTokens: 0, completionTokens: 0, reasoningTokens: 0, cost: 0, f1Sum: 0 };
  }

  console.log('╔═══════════════════════════════════════════════════════════════╗');
  console.log('║  SimAlign vs LLM Alignment (word-mapping, gpt-oss-120b)     ║');
  console.log('║  Reasoning levels: none / low / medium / high               ║');
  console.log('╚═══════════════════════════════════════════════════════════════╝\n');

  for (const tc of testCases) {
    console.log(`━━━ ${tc.name} ━━━`);
    console.log(`  src: ${tc.srcTokens.join(' ')}`);
    console.log(`  tgt: ${tc.tgtTokens.join(' ')}`);
    if (tc.notes) console.log(`  note: ${tc.notes}`);
    console.log();

    // Run SimAlign first as reference
    let simalign: RunResult;
    try {
      simalign = await runSimAlign(tc);
    } catch (e: any) {
      console.log(`  SimAlign: ERROR - ${e.message}\n`);
      continue;
    }

    console.log(`  ┌─ SimAlign (${Math.round(simalign.durationMs)}ms, ${simalign.pairs.length} pairs) [REFERENCE]`);
    console.log(formatAlignment(simalign.pairs, tc));
    console.log();
    totals['SimAlign'].duration += simalign.durationMs;
    totals['SimAlign'].calls++;

    // Run LLM at each reasoning level sequentially (to avoid rate limits)
    for (const level of reasoningLevels) {
      try {
        const llm = await runLLM(tc, level);
        const metrics = computeMetrics(llm.pairs, simalign.pairs);

        const ms = Math.round(llm.durationMs);
        const u = llm.usage;
        const tokenInfo = u
          ? `${u.prompt_tokens}+${u.completion_tokens}tok${u.reasoning_tokens ? ` (${u.reasoning_tokens} reasoning)` : ''}`
          : 'no usage data';
        const costInfo = llm.cost !== undefined ? `$${llm.cost.toFixed(6)}` : '';

        console.log(`  ┌─ ${llm.label} (${ms}ms, ${llm.pairs.length} pairs) ${tokenInfo} ${costInfo}`);
        console.log(formatAlignment(llm.pairs, tc));
        console.log(`    F1=${metrics.f1.toFixed(2)} P=${metrics.precision.toFixed(2)} R=${metrics.recall.toFixed(2)} (vs SimAlign)`);
        console.log();

        // Accumulate
        const t = totals[level];
        t.duration += llm.durationMs;
        t.calls++;
        if (u) {
          t.promptTokens += u.prompt_tokens;
          t.completionTokens += u.completion_tokens;
          t.reasoningTokens += u.reasoning_tokens ?? 0;
          t.cost += llm.cost ?? 0;
        }
        t.f1Sum += metrics.f1;
      } catch (e: any) {
        console.log(`  ┌─ gpt-oss (${level}): ERROR - ${e.message}\n`);
      }
    }
    console.log();
  }

  // ── Summary table ──
  const n = testCases.length;
  console.log('\n═══════════════════════════════════════════════════════════════');
  console.log('SUMMARY (aggregated over all test cases)');
  console.log('═══════════════════════════════════════════════════════════════\n');

  console.log(
    'Method'.padEnd(24) +
    'Avg ms'.padStart(8) +
    'Avg F1'.padStart(8) +
    'Prompt'.padStart(8) +
    'Compl'.padStart(8) +
    'Reason'.padStart(8) +
    'Total$'.padStart(10)
  );
  console.log('─'.repeat(74));

  for (const [label, t] of Object.entries(totals)) {
    if (t.calls === 0) continue;
    const avgMs = Math.round(t.duration / t.calls);
    const avgF1 = label === 'SimAlign' ? '  ref' : (t.f1Sum / t.calls).toFixed(2);
    const prompt = t.promptTokens || '-';
    const compl = t.completionTokens || '-';
    const reason = t.reasoningTokens || '-';
    const cost = t.cost > 0 ? `$${t.cost.toFixed(4)}` : '-';

    const displayLabel = label === 'SimAlign' ? 'SimAlign' : `gpt-oss (${label})`;

    console.log(
      displayLabel.padEnd(24) +
      String(avgMs).padStart(8) +
      String(avgF1).padStart(8) +
      String(prompt).padStart(8) +
      String(compl).padStart(8) +
      String(reason).padStart(8) +
      cost.padStart(10)
    );
  }

  // ── Book cost extrapolation ──
  console.log('\n═══════════════════════════════════════════════════════════════');
  console.log('COST EXTRAPOLATION: 300-page book');
  console.log('═══════════════════════════════════════════════════════════════\n');

  // Assumptions
  const PAGES = 300;
  const SENTENCES_PER_PAGE = 12; // ~12 sentences per page in a novel
  const TOTAL_SENTENCES = PAGES * SENTENCES_PER_PAGE;
  const AVG_TOKENS_PER_SENTENCE = 10; // source tokens

  console.log(`Assumptions: ${PAGES} pages, ~${SENTENCES_PER_PAGE} sentences/page = ${TOTAL_SENTENCES} sentences`);
  console.log(`Average ~${AVG_TOKENS_PER_SENTENCE} source tokens per sentence\n`);

  // We tested 15 sentences. Extrapolate per-sentence costs.
  for (const [label, t] of Object.entries(totals)) {
    if (t.calls === 0 || label === 'SimAlign') continue;

    const costPerSentence = t.cost / t.calls;
    const bookCost = costPerSentence * TOTAL_SENTENCES;
    const avgMs = t.duration / t.calls;
    const bookTimeSec = (avgMs * TOTAL_SENTENCES) / 1000;
    const bookTimeMin = bookTimeSec / 60;

    const promptPerSentence = t.promptTokens / t.calls;
    const complPerSentence = t.completionTokens / t.calls;
    const reasonPerSentence = t.reasoningTokens / t.calls;

    const displayLabel = `gpt-oss (${label})`;
    console.log(`${displayLabel}:`);
    console.log(`  Per sentence: ${promptPerSentence.toFixed(0)} prompt + ${complPerSentence.toFixed(0)} completion${reasonPerSentence > 0 ? ` (${reasonPerSentence.toFixed(0)} reasoning)` : ''} tokens = $${costPerSentence.toFixed(6)}`);
    console.log(`  Full book:    ${(promptPerSentence * TOTAL_SENTENCES / 1000).toFixed(0)}K prompt + ${(complPerSentence * TOTAL_SENTENCES / 1000).toFixed(0)}K completion tokens`);
    console.log(`  Book cost:    $${bookCost.toFixed(2)}`);
    console.log(`  Book time:    ${bookTimeMin.toFixed(1)} minutes (sequential, ${avgMs.toFixed(0)}ms/sentence)`);
    console.log();
  }

  // SimAlign timing
  const simT = totals['SimAlign'];
  if (simT.calls > 0) {
    const simAvgMs = simT.duration / simT.calls;
    const simBookSec = (simAvgMs * TOTAL_SENTENCES) / 1000;
    console.log(`SimAlign (reference):`);
    console.log(`  Per sentence: ${simAvgMs.toFixed(0)}ms`);
    console.log(`  Book time:    ${(simBookSec / 60).toFixed(1)} minutes (sequential)`);
    console.log(`  Book cost:    $0 (self-hosted, but requires GPU server)`);
  }
}

main().catch(err => {
  console.error('Fatal:', err);
  process.exit(1);
});
