/**
 * Compare alignment quality across providers/models using the
 * word-mapping prompt approach. SimAlign as ground truth.
 *
 * Usage: npx tsx experiments/llm-alignment/compareModels.ts
 *        npx tsx experiments/llm-alignment/compareModels.ts "Separable"
 *        npx tsx experiments/llm-alignment/compareModels.ts --no-simalign
 */

import { testCases } from './testCases';
import type { TestCase, AlignmentPair } from './types';
import { callLLM, MODELS, type ModelKey, type LLMResponse } from './llm';

const SIMALIGN_URL = 'http://localhost:8000';

const TEST_MODELS: ModelKey[] = [
  'gpt-oss-120b',
  'gpt-5-mini',
  'deepseek-reasoner',
  'mistral-large-3',
  'qwen3-235b',
  'qwen3.5-397b',
];

// ── Word-mapping prompt (same as approaches/wordMapping.ts) ──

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

// ── Parsing ──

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

function parseAlignment(content: string, tc: TestCase): AlignmentPair[] {
  const pairs: AlignmentPair[] = [];
  const usedSrc = new Set<number>();
  const usedTgt = new Set<number>();

  for (const line of content.split('\n')) {
    const arrowMatch = line.match(/^(.+?)\s*->?\s*(.+)$/);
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

  return pairs;
}

// ── SimAlign ──

async function runSimAlign(tc: TestCase): Promise<{ pairs: AlignmentPair[]; durationMs: number }> {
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
  return { pairs, durationMs: performance.now() - start };
}

// ── Metrics ──

function computeMetrics(pred: AlignmentPair[], ref: AlignmentPair[]) {
  const predSet = new Set(pred.map(p => `${p.src}-${p.tgt}`));
  const refSet = new Set(ref.map(p => `${p.src}-${p.tgt}`));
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

// ── Main ──

interface ModelStats {
  f1Sum: number;
  calls: number;
  duration: number;
  promptTok: number;
  complTok: number;
  cost: number;
  errors: number;
}

async function main() {
  const args = process.argv.slice(2);
  const filterName = args.find(a => !a.startsWith('--'));
  const skipSimAlign = args.includes('--no-simalign');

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
  console.log(`║  Cross-Provider Model Comparison (word-mapping prompt)                 ║`);
  console.log(`║  Models: ${TEST_MODELS.join(', ').padEnd(61)}║`);
  console.log(`║  ${cases.length} test case(s)${' '.repeat(60)}║`);
  console.log(`╚══════════════════════════════════════════════════════════════════════════╝\n`);

  const stats: Record<ModelKey, ModelStats> = {} as any;
  for (const m of TEST_MODELS) {
    stats[m] = { f1Sum: 0, calls: 0, duration: 0, promptTok: 0, complTok: 0, cost: 0, errors: 0 };
  }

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

    // Run all models sequentially (avoid rate limits across providers)
    for (const model of TEST_MODELS) {
      const s = stats[model];
      try {
        const start = performance.now();
        const resp = await callLLM(SYSTEM_PROMPT, buildUserPrompt(tc), model);
        const durationMs = performance.now() - start;
        const pairs = parseAlignment(resp.content, tc);

        const ms = Math.round(durationMs);
        const tokInfo = `${resp.usage.prompt_tokens}+${resp.usage.completion_tokens}tok`;
        const def = MODELS[model];
        const cost = (resp.usage.prompt_tokens / 1_000_000) * def.pricing.input
          + (resp.usage.completion_tokens / 1_000_000) * def.pricing.output;

        console.log(`  ┌─ ${model} (${ms}ms, ${pairs.length} pairs) ${tokInfo} $${cost.toFixed(6)}`);
        console.log(formatAlignment(pairs, tc));

        if (refPairs) {
          const m = computeMetrics(pairs, refPairs);
          console.log(`    F1=${m.f1.toFixed(2)} P=${m.precision.toFixed(2)} R=${m.recall.toFixed(2)}`);
          s.f1Sum += m.f1;
        }
        console.log();

        s.calls++;
        s.duration += durationMs;
        s.promptTok += resp.usage.prompt_tokens;
        s.complTok += resp.usage.completion_tokens;
        s.cost += cost;
      } catch (e: any) {
        console.log(`  ┌─ ${model}: ERROR - ${e.message.slice(0, 120)}\n`);
        s.errors++;
      }
    }

    console.log();
  }

  // ── Summary table ──
  const n = cases.length;
  console.log('═══════════════════════════════════════════════════════════════════════════');
  console.log('SUMMARY');
  console.log('═══════════════════════════════════════════════════════════════════════════\n');

  console.log(
    'Model'.padEnd(24) +
    'Avg F1'.padStart(8) +
    'Avg ms'.padStart(8) +
    'Prompt'.padStart(8) +
    'Compl'.padStart(8) +
    'Total$'.padStart(10) +
    'Errs'.padStart(6)
  );
  console.log('─'.repeat(72));

  for (const model of TEST_MODELS) {
    const s = stats[model];
    if (s.calls === 0 && s.errors === 0) continue;
    const avgF1 = hasSimAlign && s.calls > 0 ? (s.f1Sum / s.calls).toFixed(2) : 'n/a';
    const avgMs = s.calls > 0 ? Math.round(s.duration / s.calls).toString() : '-';
    console.log(
      model.padEnd(24) +
      avgF1.padStart(8) +
      avgMs.padStart(8) +
      s.promptTok.toString().padStart(8) +
      s.complTok.toString().padStart(8) +
      `$${s.cost.toFixed(4)}`.padStart(10) +
      (s.errors > 0 ? s.errors.toString() : '-').padStart(6)
    );
  }

  // ── Book cost extrapolation ──
  console.log('\n═══════════════════════════════════════════════════════════════════════════');
  console.log('COST EXTRAPOLATION: 300-page book (3,600 sentences)');
  console.log('═══════════════════════════════════════════════════════════════════════════\n');

  for (const model of TEST_MODELS) {
    const s = stats[model];
    if (s.calls === 0) continue;
    const costPerSentence = s.cost / s.calls;
    const bookCost = costPerSentence * 3600;
    const avgMs = s.duration / s.calls;
    const bookTimeMin = (avgMs * 3600) / 1000 / 60;
    const promptPerSentence = s.promptTok / s.calls;
    const complPerSentence = s.complTok / s.calls;

    console.log(`${model}:`);
    console.log(`  Per sentence: ${promptPerSentence.toFixed(0)} prompt + ${complPerSentence.toFixed(0)} completion tokens, $${costPerSentence.toFixed(6)}, ${avgMs.toFixed(0)}ms`);
    console.log(`  Book cost:    $${bookCost.toFixed(2)}`);
    console.log(`  Book time:    ${bookTimeMin.toFixed(1)} min (sequential)`);
    console.log();
  }
}

main().catch(err => {
  console.error('Fatal:', err);
  process.exit(1);
});
