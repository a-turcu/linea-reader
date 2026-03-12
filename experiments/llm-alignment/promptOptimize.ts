/**
 * Prompt optimization benchmark: baseline vs optimized word-mapping prompt.
 * Tests gpt-oss-120b at 'low' reasoning on:
 * - 15 standard test cases (with F1 vs SimAlign when server available)
 * - 16 expression-heavy cases (pair count and qualitative comparison)
 *
 * Usage:
 *   npx tsx experiments/llm-alignment/promptOptimize.ts
 *   npx tsx experiments/llm-alignment/promptOptimize.ts --no-simalign
 *   npx tsx experiments/llm-alignment/promptOptimize.ts --expressions-only
 *   npx tsx experiments/llm-alignment/promptOptimize.ts --standard-only
 *   npx tsx experiments/llm-alignment/promptOptimize.ts "Farcela"
 */

import { testCases } from './testCases';
import { tokenize } from './tokenizer';
import type { TestCase, AlignmentPair, AlignmentResult } from './types';
import * as baseline from './approaches/wordMapping';
import * as optimized from './approaches/optimizedWordMapping';

const SIMALIGN_URL = 'http://localhost:8000';
const MODEL = 'gpt-oss-120b' as const;
const REASONING = 'low' as const;

// ── Expression test cases (same as expressionBenchmark.ts) ──

const EXPRESSION_CASES: { name: string; lang: string; src: string; tgt: string; expressions: string[] }[] = [
  // Dutch
  { name: 'NL: Separable verb in subordinate', lang: 'nl', src: 'Ik weet niet waarom hij de deur opendeed', tgt: 'I do not know why he opened the door', expressions: ['opendeed → opened (separable: open+deed)'] },
  { name: 'NL: Double separable + idiom', lang: 'nl', src: 'Hij nam het haar heel erg kwalijk', tgt: 'He held it very much against her', expressions: ['kwalijk nemen → to hold against', 'heel erg → very much'] },
  { name: 'NL: Fixed expression + er-compound', lang: 'nl', src: 'Ze had er geen zin meer in', tgt: 'She did not feel like it anymore', expressions: ['er...zin in hebben → to feel like', 'geen...meer → not...anymore'] },
  { name: 'NL: Pronominal adverb split', lang: 'nl', src: 'Daar heb ik nog nooit van gehoord', tgt: 'I have never heard of that', expressions: ['daar...van → of that (split "daarvan")', 'nog nooit → never'] },
  // Italian
  { name: 'IT: Farcela idiom', lang: 'it', src: 'Non ce la faccio più a sopportarlo', tgt: "I can't take it anymore to bear him", expressions: ["non ce la faccio → I can't take it", 'sopportarlo → to bear him'] },
  { name: 'IT: Andarsene + compound tense', lang: 'it', src: 'Se ne sono andati senza dire niente', tgt: 'They left without saying anything', expressions: ['se ne sono andati → they left (andarsene)', 'senza dire niente → without saying anything'] },
  { name: 'IT: Stare per + gerund', lang: 'it', src: 'Stavo per andarmene quando mi ha chiamato', tgt: 'I was about to leave when he called me', expressions: ['stavo per → I was about to', 'andarmene → leave', 'mi ha chiamato → called me'] },
  // Spanish
  { name: 'ES: Tener que ver + negative', lang: 'es', src: 'Eso no tiene nada que ver con lo que pasó', tgt: 'That has nothing to do with what happened', expressions: ['no tiene nada que ver → has nothing to do', 'lo que pasó → what happened'] },
  { name: 'ES: Darse cuenta + clitic', lang: 'es', src: 'No me di cuenta de que se había ido', tgt: 'I did not realize that he had left', expressions: ['darse cuenta → to realize', 'se había ido → had left'] },
  { name: 'ES: Echar de menos + compound', lang: 'es', src: 'La echo mucho de menos desde que se fue', tgt: 'I miss her a lot since she left', expressions: ['echar de menos → to miss', 'se fue → she left'] },
  // German
  { name: 'DE: Trennbar in Nebensatz', lang: 'de', src: 'Ich weiß nicht ob er morgen mitkommt', tgt: 'I do not know if he is coming along tomorrow', expressions: ['mitkommt → is coming along', 'weiß nicht → do not know'] },
  { name: 'DE: Sich auf etwas freuen', lang: 'de', src: 'Ich freue mich schon sehr darauf', tgt: 'I am already looking forward to it very much', expressions: ['sich freuen auf → to look forward to', 'darauf → to it'] },
  { name: 'DE: Es sich gemütlich machen', lang: 'de', src: 'Sie hat es sich auf dem Sofa gemütlich gemacht', tgt: 'She made herself comfortable on the sofa', expressions: ['es sich gemütlich machen → to make oneself comfortable'] },
  // French
  { name: 'FR: Avoir beau + infinitive', lang: 'fr', src: "J'ai beau essayer je n'y arrive pas", tgt: 'No matter how hard I try I cannot manage', expressions: ['avoir beau → no matter how hard', "n'y arrive pas → cannot manage"] },
  { name: "FR: S'en prendre à", lang: 'fr', src: "Il s'en est pris à elle sans raison", tgt: 'He went after her for no reason', expressions: ["s'en prendre à → to go after", 'sans raison → for no reason'] },
  { name: 'FR: En avoir marre + de', lang: 'fr', src: "J'en ai marre de toujours attendre", tgt: 'I am fed up with always waiting', expressions: ['en avoir marre → to be fed up', 'toujours attendre → always waiting'] },
];

function exprToTestCase(ec: typeof EXPRESSION_CASES[0]): TestCase {
  return {
    name: ec.name,
    source: ec.src,
    translation: ec.tgt,
    srcTokens: tokenize(ec.src),
    tgtTokens: tokenize(ec.tgt),
    sourceLang: ec.lang,
    notes: ec.expressions.join(' | '),
  };
}

// ── SimAlign ──

async function runSimAlign(tc: TestCase): Promise<AlignmentPair[]> {
  const resp = await fetch(`${SIMALIGN_URL}/align`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ src_words: tc.srcTokens, trg_words: tc.tgtTokens }),
  });
  if (!resp.ok) throw new Error(`SimAlign ${resp.status}`);
  const data = await resp.json();
  return (data.primary ?? data.fwd ?? []).map(([s, t]: [number, number]) => ({ src: s, tgt: t }));
}

// ── Metrics ──

function pairKey(p: AlignmentPair): string { return `${p.src}-${p.tgt}`; }

function computeF1(pred: AlignmentPair[], ref: AlignmentPair[]) {
  const predSet = new Set(pred.map(pairKey));
  const refSet = new Set(ref.map(pairKey));
  let tp = 0;
  for (const p of predSet) if (refSet.has(p)) tp++;
  const precision = predSet.size > 0 ? tp / predSet.size : 0;
  const recall = refSet.size > 0 ? tp / refSet.size : 0;
  const f1 = precision + recall > 0 ? 2 * precision * recall / (precision + recall) : 0;
  return { f1, precision, recall };
}

function countBlobs(raw: string): number {
  let blobs = 0;
  for (const line of raw.split('\n')) {
    const m = line.match(/^(.+?)\s*->\s*(.+)$/);
    if (!m) continue;
    const srcCount = m[1].split(',').filter(w => w.trim()).length;
    const tgtCount = m[2].split(',').filter(w => w.trim()).length;
    if (srcCount >= 2 && tgtCount >= 2) blobs++;
  }
  return blobs;
}

function formatAlignment(pairs: AlignmentPair[], tc: TestCase, indent = '      '): string {
  if (pairs.length === 0) return `${indent}(no alignments)`;
  const bySource = new Map<number, number[]>();
  for (const p of pairs) {
    if (!bySource.has(p.src)) bySource.set(p.src, []);
    bySource.get(p.src)!.push(p.tgt);
  }
  return [...bySource].sort((a, b) => a[0] - b[0])
    .map(([srcIdx, tgtIndices]) => {
      const src = tc.srcTokens[srcIdx] ?? `?${srcIdx}`;
      const tgts = [...new Set(tgtIndices)].sort((a, b) => a - b)
        .map(i => tc.tgtTokens[i] ?? `?${i}`).join(', ');
      return `${indent}${src} → ${tgts}`;
    }).join('\n');
}

// ── Pricing ──
const PRICING = { input: 0.15, output: 0.60 }; // per M tokens

function costFromUsage(usage: { prompt_tokens: number; completion_tokens: number }): number {
  return (usage.prompt_tokens / 1e6) * PRICING.input + (usage.completion_tokens / 1e6) * PRICING.output;
}

// ── Per-case result tracking ──

interface CaseResult {
  pairs: AlignmentPair[];
  blobs: number;
  latencyMs: number;
  tokens: number;
  cost: number;
  f1?: number;
  raw: string;
}

interface CaseComparison {
  name: string;
  baseline?: CaseResult;
  optimized?: CaseResult;
  winner: 'baseline' | 'optimized' | 'tie' | 'unknown';
}

// ── Main ──

async function main() {
  const args = process.argv.slice(2);
  const noSimalign = args.includes('--no-simalign');
  const exprOnly = args.includes('--expressions-only');
  const standardOnly = args.includes('--standard-only');
  const filter = args.find(a => !a.startsWith('--'));

  // Check SimAlign
  let simalignAvailable = false;
  if (!noSimalign) {
    try {
      const h = await fetch(`${SIMALIGN_URL}/health`);
      simalignAvailable = h.ok;
    } catch { /* not running */ }
  }

  console.log(`\n╔═══════════════════════════════════════════════════════════════════════╗`);
  console.log(`║  Prompt Optimization: baseline vs optimized (gpt-oss-120b, low)     ║`);
  console.log(`║  SimAlign: ${simalignAvailable ? 'connected' : 'not available (run server for F1 scores)'}${' '.repeat(simalignAvailable ? 33 : 5)}║`);
  console.log(`╚═══════════════════════════════════════════════════════════════════════╝\n`);

  const standardResults: CaseComparison[] = [];
  const expressionResults: CaseComparison[] = [];

  async function runCase(
    tc: TestCase,
    label: string,
    simalignPairs: AlignmentPair[] | null,
    expressionNotes?: string,
  ): Promise<CaseComparison> {
    console.log(`━━━ ${tc.name} ━━━`);
    console.log(`  src: ${tc.srcTokens.join(' ')}`);
    console.log(`  tgt: ${tc.tgtTokens.join(' ')}`);
    if (expressionNotes) console.log(`  expressions: ${expressionNotes}`);
    else if (tc.notes) console.log(`  note: ${tc.notes}`);
    console.log();

    if (simalignPairs) {
      console.log(`  [SimAlign] ${simalignPairs.length} pairs (reference)`);
      console.log(formatAlignment(simalignPairs, tc));
      console.log();
    }

    const comp: CaseComparison = { name: tc.name, winner: 'unknown' };

    // Run baseline
    try {
      const start = performance.now();
      const result = await baseline.run(tc, MODEL, REASONING);
      const ms = performance.now() - start;
      const blobs = countBlobs(result.raw);
      const cost = result.usage ? costFromUsage(result.usage) : 0;
      const tokens = result.usage?.completion_tokens ?? 0;
      const f1 = simalignPairs ? computeF1(result.pairs, simalignPairs).f1 : undefined;

      comp.baseline = { pairs: result.pairs, blobs, latencyMs: ms, tokens, cost, f1, raw: result.raw };

      const f1Label = f1 !== undefined ? ` F1=${f1.toFixed(2)}` : '';
      const blobLabel = blobs > 0 ? ` ⚠ ${blobs} blob(s)` : '';
      console.log(`  [baseline]   ${Math.round(ms)}ms, ${result.pairs.length} pairs, ${tokens}tok, $${cost.toFixed(6)}${f1Label}${blobLabel}`);
      console.log(formatAlignment(result.pairs, tc));
      console.log();
    } catch (e: any) {
      console.log(`  [baseline]   ERROR: ${e.message.slice(0, 150)}\n`);
    }

    // Run optimized
    try {
      const start = performance.now();
      const result = await optimized.run(tc, MODEL, REASONING);
      const ms = performance.now() - start;
      const blobs = countBlobs(result.raw);
      const cost = result.usage ? costFromUsage(result.usage) : 0;
      const tokens = result.usage?.completion_tokens ?? 0;
      const f1 = simalignPairs ? computeF1(result.pairs, simalignPairs).f1 : undefined;

      comp.optimized = { pairs: result.pairs, blobs, latencyMs: ms, tokens, cost, f1, raw: result.raw };

      const f1Label = f1 !== undefined ? ` F1=${f1.toFixed(2)}` : '';
      const blobLabel = blobs > 0 ? ` ⚠ ${blobs} blob(s)` : '';
      console.log(`  [optimized]  ${Math.round(ms)}ms, ${result.pairs.length} pairs, ${tokens}tok, $${cost.toFixed(6)}${f1Label}${blobLabel}`);
      console.log(formatAlignment(result.pairs, tc));
      console.log();
    } catch (e: any) {
      console.log(`  [optimized]  ERROR: ${e.message.slice(0, 150)}\n`);
    }

    // Determine winner
    if (comp.baseline && comp.optimized) {
      if (comp.baseline.f1 !== undefined && comp.optimized.f1 !== undefined) {
        const diff = comp.optimized.f1 - comp.baseline.f1;
        if (Math.abs(diff) < 0.01) comp.winner = 'tie';
        else comp.winner = diff > 0 ? 'optimized' : 'baseline';
      } else {
        // No F1: fewer blobs wins; if equal, tie
        if (comp.baseline.blobs > comp.optimized.blobs) comp.winner = 'optimized';
        else if (comp.optimized.blobs > comp.baseline.blobs) comp.winner = 'baseline';
        else comp.winner = 'tie';
      }

      const b = comp.baseline;
      const o = comp.optimized;
      const winnerLabel = comp.winner === 'tie' ? '= TIE'
        : comp.winner === 'optimized' ? '→ OPTIMIZED wins'
        : '← BASELINE wins';
      const detail = b.f1 !== undefined && o.f1 !== undefined
        ? ` (F1: ${b.f1.toFixed(2)} vs ${o.f1.toFixed(2)})`
        : ` (blobs: ${b.blobs} vs ${o.blobs}, pairs: ${b.pairs.length} vs ${o.pairs.length})`;
      console.log(`  ${winnerLabel}${detail}`);
    }

    console.log('\n');
    return comp;
  }

  // ── Standard test cases ──
  if (!exprOnly) {
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log('  STANDARD TEST CASES (15)');
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');

    for (const tc of testCases) {
      if (filter && !tc.name.toLowerCase().includes(filter.toLowerCase())) continue;

      let simalignPairs: AlignmentPair[] | null = null;
      if (simalignAvailable) {
        try { simalignPairs = await runSimAlign(tc); }
        catch { /* skip */ }
      }

      const comp = await runCase(tc, 'standard', simalignPairs);
      standardResults.push(comp);
    }
  }

  // ── Expression test cases ──
  if (!standardOnly) {
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log('  EXPRESSION TEST CASES (16)');
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');

    for (const ec of EXPRESSION_CASES) {
      if (filter && !ec.name.toLowerCase().includes(filter.toLowerCase())) continue;

      const tc = exprToTestCase(ec);

      let simalignPairs: AlignmentPair[] | null = null;
      if (simalignAvailable) {
        try { simalignPairs = await runSimAlign(tc); }
        catch { /* skip */ }
      }

      const comp = await runCase(tc, 'expression', simalignPairs, ec.expressions.join(' | '));
      expressionResults.push(comp);
    }
  }

  // ── Summary ──
  console.log('═══════════════════════════════════════════════════════════════════════');
  console.log('SUMMARY');
  console.log('═══════════════════════════════════════════════════════════════════════\n');

  const SENTENCES = 13500;

  function printSummary(label: string, results: CaseComparison[]) {
    if (results.length === 0) return;

    const bResults = results.filter(r => r.baseline).map(r => r.baseline!);
    const oResults = results.filter(r => r.optimized).map(r => r.optimized!);
    const wins = { baseline: 0, optimized: 0, tie: 0 };
    for (const r of results) {
      if (r.winner === 'baseline') wins.baseline++;
      else if (r.winner === 'optimized') wins.optimized++;
      else if (r.winner === 'tie') wins.tie++;
    }

    console.log(`  ${label}:`);
    console.log(`${''.padEnd(18)}${'Baseline'.padStart(12)}${'Optimized'.padStart(12)}${'Delta'.padStart(12)}`);
    console.log(`  ${'─'.repeat(50)}`);

    // F1
    const bF1s = bResults.filter(r => r.f1 !== undefined).map(r => r.f1!);
    const oF1s = oResults.filter(r => r.f1 !== undefined).map(r => r.f1!);
    if (bF1s.length > 0 && oF1s.length > 0) {
      const bAvg = bF1s.reduce((a, b) => a + b, 0) / bF1s.length;
      const oAvg = oF1s.reduce((a, b) => a + b, 0) / oF1s.length;
      const delta = oAvg - bAvg;
      const arrow = delta > 0.005 ? ' ↑' : delta < -0.005 ? ' ↓' : ' =';
      console.log(`${'  Avg F1'.padEnd(18)}${bAvg.toFixed(3).padStart(12)}${oAvg.toFixed(3).padStart(12)}${((delta >= 0 ? '+' : '') + delta.toFixed(3) + arrow).padStart(12)}`);
    }

    // Pairs
    if (bResults.length > 0 && oResults.length > 0) {
      const bPairs = bResults.reduce((s, r) => s + r.pairs.length, 0) / bResults.length;
      const oPairs = oResults.reduce((s, r) => s + r.pairs.length, 0) / oResults.length;
      console.log(`${'  Avg pairs'.padEnd(18)}${bPairs.toFixed(1).padStart(12)}${oPairs.toFixed(1).padStart(12)}`);

      const bBlobs = bResults.reduce((s, r) => s + r.blobs, 0);
      const oBlobs = oResults.reduce((s, r) => s + r.blobs, 0);
      console.log(`${'  Total blobs'.padEnd(18)}${String(bBlobs).padStart(12)}${String(oBlobs).padStart(12)}${((oBlobs < bBlobs ? '  ↓ fewer' : oBlobs > bBlobs ? '  ↑ more' : '')).padStart(12)}`);

      const bMs = bResults.reduce((s, r) => s + r.latencyMs, 0) / bResults.length;
      const oMs = oResults.reduce((s, r) => s + r.latencyMs, 0) / oResults.length;
      console.log(`${'  Avg latency'.padEnd(18)}${(Math.round(bMs) + 'ms').padStart(12)}${(Math.round(oMs) + 'ms').padStart(12)}`);

      const bTok = bResults.reduce((s, r) => s + r.tokens, 0) / bResults.length;
      const oTok = oResults.reduce((s, r) => s + r.tokens, 0) / oResults.length;
      console.log(`${'  Avg compl tok'.padEnd(18)}${Math.round(bTok).toString().padStart(12)}${Math.round(oTok).toString().padStart(12)}`);

      const bCostPer = bResults.reduce((s, r) => s + r.cost, 0) / bResults.length;
      const oCostPer = oResults.reduce((s, r) => s + r.cost, 0) / oResults.length;
      console.log(`${'  Book cost'.padEnd(18)}${('$' + (bCostPer * SENTENCES).toFixed(2)).padStart(12)}${('$' + (oCostPer * SENTENCES).toFixed(2)).padStart(12)}`);

      const bBookMin = (bMs * SENTENCES) / 1000 / 60;
      const oBookMin = (oMs * SENTENCES) / 1000 / 60;
      console.log(`${'  Book time'.padEnd(18)}${(bBookMin.toFixed(0) + ' min').padStart(12)}${(oBookMin.toFixed(0) + ' min').padStart(12)}`);
    }

    console.log(`${'  Wins'.padEnd(18)}${String(wins.baseline).padStart(12)}${String(wins.optimized).padStart(12)}${('(' + wins.tie + ' ties)').padStart(12)}`);
    console.log();
  }

  if (!exprOnly) printSummary(`Standard (${standardResults.length} cases)`, standardResults);
  if (!standardOnly) printSummary(`Expression (${expressionResults.length} cases)`, expressionResults);

  // Combined
  const allResults = [...standardResults, ...expressionResults];
  if (allResults.length > 0 && standardResults.length > 0 && expressionResults.length > 0) {
    printSummary(`Combined (${allResults.length} cases)`, allResults);
  }
}

main().catch(err => {
  console.error('Fatal:', err);
  process.exit(1);
});
