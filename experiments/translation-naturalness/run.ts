/**
 * Run all 5 prompt variants against the dataset.
 *
 * Usage: npx tsx experiments/translation-naturalness/run.ts
 */

import { dataset } from './dataset';
import { runBaseline, runSplit, runRelaxed, runShort, runL1First } from './variants';
import type { ExperimentResult, VariantResult } from './types';
import { writeFileSync } from 'fs';
import { resolve } from 'path';

const RUNNERS = [
  { name: 'BASELINE (current)', fn: runBaseline },
  { name: 'SPLIT (two-stage)', fn: runSplit },
  { name: 'RELAXED (no tense match)', fn: runRelaxed },
  { name: 'SHORT (minimal)', fn: runShort },
  { name: 'L1_FIRST', fn: runL1First },
];

function clozeQualityIssues(clozeEn: string, l1: string, notes: string): string[] {
  const issues: string[] = [];
  if (!clozeEn) issues.push('CLOZE_EN is empty');
  else {
    if (!clozeEn.includes('___')) issues.push('CLOZE_EN missing blank marker');
    const blanks = (clozeEn.match(/___/g) || []).length;
    if (blanks !== 1) issues.push(`CLOZE_EN has ${blanks} blanks (need exactly 1)`);
    const words = clozeEn.replace(/___/g, '').trim().split(/\s+/);
    if (words.length < 5 || words.length > 15) issues.push(`CLOZE_EN word count ${words.length} (target 6-14)`);
  }
  if (!l1) issues.push('L1 is empty');
  if (!clozeEn.includes('___') && l1) {
    // Check if L1 appears before blank - sometimes model puts L1 outside
  }
  return issues;
}

function color(s: string, severity: 'good' | 'bad' | 'warn'): string {
  if (severity === 'good') return `\x1b[32m${s}\x1b[0m`;  // green
  if (severity === 'bad') return `\x1b[31m${s}\x1b[0m`;    // red
  return `\x1b[33m${s}\x1b[0m`;                             // yellow
}

async function main() {
  console.log('═'.repeat(100));
  console.log('  TRANSLATION NATURALNESS EXPERIMENT');
  console.log(`  Dataset: ${dataset.length} test cases across 5 languages`);
  console.log(`  Variants: ${RUNNERS.map(r => r.name).join(', ')}`);
  console.log(`  Model: openai/gpt-oss-120b`);
  console.log('═'.repeat(100));

  const allResults: ExperimentResult[] = [];

  for (const tc of dataset) {
    console.log(`\n${'─'.repeat(100)}`);
    console.log(`  [${tc.id}] ${tc.word} (${tc.sourceLang})`);
    console.log(`  Sentence: ${tc.sentence}`);
    console.log(`  Notes: ${tc.notes}`);
    if (tc.surface) console.log(`  Surface: ${tc.surface}`);
    if (tc.construction) console.log(`  Construction: ${tc.construction}`);

    const results: VariantResult[] = [];

    for (const runner of RUNNERS) {
      process.stdout.write(`    ${runner.name}... `);
      try {
        const result = await runner.fn(tc);
        result.issues = clozeQualityIssues(result.clozeEn, result.l1, tc.notes);
        results.push(result);
        console.log(color(`✓ (${result.usage.totalTokens}t)`, result.issues.length === 0 ? 'good' : 'warn'));
        if (result.issues.length > 0) {
          result.issues.forEach(i => console.log(`      ⚠ ${i}`));
        }
      } catch (err) {
        console.log(color('✗ FAILED', 'bad'));
        results.push({
          variant: runner.name,
          lemma: '', pos: '', definition: '', example: '', clozeEn: '', l1: '', raw: '',
          usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
          issues: [`Error: ${err}`],
        });
      }
    }

    allResults.push({ testCase: tc, results });
  }

  // ── Print side-by-side comparison ──
  console.log('\n\n' + '█'.repeat(100));
  console.log('  SIDE-BY-SIDE COMPARISON');
  console.log('█'.repeat(100));

  for (const exp of allResults) {
    const tc = exp.testCase;
    console.log(`\n${'═'.repeat(100)}`);
    console.log(`  ${tc.id}: Word="${tc.word}" Lang=${tc.sourceLang}`);
    console.log(`  Source: ${tc.sentence}`);
    console.log('');

    // Print EXAMPLE
    console.log(`  EXAMPLE (L2):`);
    for (const r of exp.results) {
      console.log(`    ${r.variant.padEnd(22)} ${r.example || '(empty)'}`);
    }

    console.log('');
    console.log(`  CLOZE_EN:`);
    for (const r of exp.results) {
      const status = r.issues.length === 0 ? ' ' : '⚠';
      console.log(`    ${status} ${r.variant.padEnd(22)} ${r.clozeEn || '(empty)'}`);
    }

    console.log('');
    console.log(`  L1:`);
    for (const r of exp.results) {
      console.log(`    ${r.variant.padEnd(22)} ${r.l1 || '(empty)'}`);
    }

    console.log('');
    console.log(`  DEFINITION:`);
    for (const r of exp.results) {
      console.log(`    ${r.variant.padEnd(22)} ${r.definition || '(empty)'}`);
    }
  }

  // ── Summary stats ──
  console.log(`\n\n${'█'.repeat(100)}`);
  console.log('  SUMMARY');
  console.log('█'.repeat(100));

  for (const runner of RUNNERS) {
    const variantResults = allResults.flatMap(exp =>
      exp.results.filter(r => r.variant === runner.name),
    );
    const totalTokens = variantResults.reduce((s, r) => s + r.usage.totalTokens, 0);
    const avgTokens = variantResults.length > 0 ? Math.round(totalTokens / variantResults.length) : 0;
    const issuesCount = variantResults.reduce((s, r) => s + r.issues.length, 0);
    const emptyCloze = variantResults.filter(r => !r.clozeEn).length;
    const noBlank = variantResults.filter(r => r.clozeEn && !r.clozeEn.includes('___')).length;

    console.log(`\n  ${runner.name}:`);
    console.log(`    Avg tokens: ${avgTokens}`);
    console.log(`    Issues: ${issuesCount} across ${variantResults.length} cases`);
    if (emptyCloze > 0) console.log(`    Empty CLOZE_EN: ${emptyCloze}`);
    if (noBlank > 0) console.log(`    Missing blank: ${noBlank}`);
  }

  // ── Save results ──
  const outputPath = resolve(__dirname, 'results.json');
  writeFileSync(outputPath, JSON.stringify(allResults, null, 2));
  console.log(`\n\nResults saved to ${outputPath}`);

  // ── Generate markdown report ──
  generateReport(allResults);
}

function generateReport(results: ExperimentResult[]) {
  const lines: string[] = [];

  lines.push('# Translation Naturalness — Experiment Results');
  lines.push('');
  lines.push(`**Date:** ${new Date().toISOString().slice(0, 10)}`);
  lines.push('**Model:** openai/gpt-oss-120b (Groq, temperature 0.3, reasoning_effort: low)');
  lines.push(`**Dataset:** ${dataset.length} test cases across 5 languages`);
  lines.push('');
  lines.push('## Variants Tested');
  lines.push('');
  lines.push('| # | Variant | Description |');
  lines.push('|---|---------|-------------|');
  lines.push('| 1 | **BASELINE** | Current prompt from generateChain.ts — full system prompt with tense/form matching requirement |');
  lines.push('| 2 | **SPLIT** | Two-stage: first generate L2 content (LEMMA/POS/DEFINITION/EXAMPLE), then separately translate EXAMPLE to CLOZE_EN + L1 |');
  lines.push('| 3 | **RELAXED** | Single prompt but remove "MATCH THE TENSE/FORM" rule → "Translate naturally, not literally" |');
  lines.push('| 4 | **SHORT** | Minimal system prompt (~10 lines) focused only on essential rules |');
  lines.push('| 5 | **L1_FIRST** | Generate L1 first (decide the natural English equivalent), then build CLOZE_EN around it |');
  lines.push('');

  // Test case results
  for (const exp of results) {
    const tc = exp.testCase;
    lines.push(`---`);
    lines.push(`## ${tc.id}: \`${tc.word}\` (${tc.sourceLang.toUpperCase()})`);
    lines.push('');
    lines.push(`**Sentence:** ${tc.sentence}`);
    if (tc.surface) lines.push(`**Surface:** ${tc.surface}`);
    if (tc.construction) lines.push(`**Construction:** ${tc.construction}`);
    lines.push(`**Goal:** ${tc.notes}`);
    lines.push('');

    lines.push('| Variant | CLOZE_EN | L1 | Issues | Tokens |');
    lines.push('|---------|----------|----|--------|--------|');

    for (const r of exp.results) {
      const issues = r.issues.length > 0 ? r.issues.join('; ') : 'none';
      const clozeDisplay = r.clozeEn ? `\`${r.clozeEn}\`` : '(empty)';
      const l1Display = r.l1 || '(empty)';
      lines.push(`| ${r.variant} | ${clozeDisplay} | \`${l1Display}\` | ${issues} | ${r.usage.totalTokens} |`);
    }
    lines.push('');
  }

  lines.push(`---`);
  lines.push('## Qualitative Analysis');

  // Add analysis template
  lines.push('');
  lines.push('### How to Judge');
  lines.push('');
  lines.push('Rate each CLOZE_EN on a scale of 1 (unusable) to 5 (native-quality):');
  lines.push('- **5:** Sounds like a native English speaker wrote it. Tense, word order, and idioms are all natural.');
  lines.push('- **4:** Minor awkwardness but completely understandable.');
  lines.push('- **3:** Understandable but clearly translated — reads like ESL.');
  lines.push('- **2:** Grammatically incorrect or very stilted.');
  lines.push('- **1:** Empty, missing blank, or nonsensical.');
  lines.push('');
  lines.push('### Key Questions');
  lines.push('');
  lines.push('1. Does the SPLIT (two-stage) approach produce more natural CLOZE_EN at the cost of extra tokens?');
  lines.push('2. Does removing "MATCH THE TENSE/FORM" (RELAXED) fix the tense-matching problem?');
  lines.push('3. Can a SHORT prompt match or beat the verbose BASELINE?');
  lines.push('4. Does L1_FIRST produce more idiomatic L1 choices?');
  lines.push('5. Which variant handles separable verbs, reflexive constructions, and compound tenses best?');
  lines.push('');
  lines.push('### Ratings & Notes');
  lines.push('');
  lines.push('(Fill in after reviewing)');
  lines.push('');

  const reportPath = resolve(__dirname, 'REPORT.md');
  writeFileSync(reportPath, lines.join('\n'));
  console.log(`Report template saved to ${reportPath}`);
}

main().catch(console.error);
