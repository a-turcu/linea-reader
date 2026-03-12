import { testCases } from './testCases';
import type { TestCase, ApproachResult, AlignmentPair } from './types';
import type { ModelKey } from './groq';
import * as indexBased from './approaches/indexBased';
import * as wordMapping from './approaches/wordMapping';
import * as taggedInline from './approaches/taggedInline';

const approaches = [
  { name: 'index-based', run: indexBased.run },
  { name: 'word-mapping', run: wordMapping.run },
  { name: 'tagged-inline', run: taggedInline.run },
];

// ── Display helpers ──

function formatAlignment(pairs: AlignmentPair[], tc: TestCase): string {
  if (pairs.length === 0) return '  (no alignments)';

  // Group by source index
  const bySource = new Map<number, number[]>();
  for (const p of pairs) {
    if (!bySource.has(p.src)) bySource.set(p.src, []);
    bySource.get(p.src)!.push(p.tgt);
  }

  const lines: string[] = [];
  // Show aligned source words
  for (const [srcIdx, tgtIndices] of [...bySource].sort((a, b) => a[0] - b[0])) {
    const srcWord = tc.srcTokens[srcIdx] ?? `?${srcIdx}`;
    const tgtWords = tgtIndices
      .sort((a, b) => a - b)
      .map(i => tc.tgtTokens[i] ?? `?${i}`)
      .join(', ');
    lines.push(`  ${srcWord} → ${tgtWords}`);
  }

  // Show unaligned source words
  const alignedSrc = new Set(bySource.keys());
  const unalignedSrc = tc.srcTokens
    .map((t, i) => (!alignedSrc.has(i) ? t : null))
    .filter(Boolean);
  if (unalignedSrc.length > 0) {
    lines.push(`  [unaligned src: ${unalignedSrc.join(', ')}]`);
  }

  // Show unaligned target words
  const alignedTgt = new Set(pairs.map(p => p.tgt));
  const unalignedTgt = tc.tgtTokens
    .map((t, i) => (!alignedTgt.has(i) ? t : null))
    .filter(Boolean);
  if (unalignedTgt.length > 0) {
    lines.push(`  [unaligned tgt: ${unalignedTgt.join(', ')}]`);
  }

  return lines.join('\n');
}

function formatCompactPairs(pairs: AlignmentPair[]): string {
  return pairs.map(p => `${p.src}-${p.tgt}`).join(' ');
}

// ── Main ──

async function runSingle(
  tc: TestCase,
  approachName: string,
  runFn: (tc: TestCase, model: ModelKey) => Promise<any>,
  model: ModelKey,
): Promise<ApproachResult> {
  const start = performance.now();
  const result = await runFn(tc, model);
  const durationMs = performance.now() - start;
  return { approach: approachName, result, durationMs, model };
}

async function main() {
  const args = process.argv.slice(2);
  const model: ModelKey = (args.find(a => a.startsWith('--model='))?.split('=')[1] as ModelKey) || 'llama-3.3-70b';
  const filterName = args.find(a => !a.startsWith('--'));
  const showRaw = args.includes('--raw');

  const cases = filterName
    ? testCases.filter(tc => tc.name.toLowerCase().includes(filterName.toLowerCase()))
    : testCases;

  if (cases.length === 0) {
    console.log('No matching test cases. Available:');
    testCases.forEach(tc => console.log(`  - ${tc.name}`));
    return;
  }

  console.log(`\n╔══════════════════════════════════════════════════════════╗`);
  console.log(`║  LLM Alignment Experiment — model: ${model.padEnd(20)}║`);
  console.log(`║  ${cases.length} test case(s), ${approaches.length} approaches${' '.repeat(30)}║`);
  console.log(`╚══════════════════════════════════════════════════════════╝\n`);

  for (const tc of cases) {
    console.log(`━━━ ${tc.name} ━━━`);
    console.log(`  src: ${tc.srcTokens.join(' ')}`);
    console.log(`  tgt: ${tc.tgtTokens.join(' ')}`);
    if (tc.notes) console.log(`  note: ${tc.notes}`);
    console.log();

    // Run all three approaches in parallel
    const results = await Promise.all(
      approaches.map(a => runSingle(tc, a.name, a.run, model)),
    );

    for (const r of results) {
      const ms = Math.round(r.durationMs);
      const pairCount = r.result.pairs.length;
      console.log(`  ┌─ ${r.approach} (${ms}ms, ${pairCount} pairs)`);
      console.log(formatAlignment(r.result.pairs, tc));
      if (showRaw) {
        console.log(`  raw: ${r.result.raw.replace(/\n/g, '\\n').slice(0, 200)}`);
      }
      console.log();
    }
    console.log();
  }
}

main().catch(err => {
  console.error('Fatal:', err);
  process.exit(1);
});
