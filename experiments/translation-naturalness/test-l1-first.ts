/**
 * Quick test: run the new L1_FIRST prompt against all 16 test cases.
 * Usage: npx tsx experiments/translation-naturalness/test-l1-first.ts
 */

import { dataset } from './dataset';
import { runL1First } from './variants';
import { writeFileSync } from 'fs';
import { resolve } from 'path';

const RUNNER = { name: 'L1_FIRST (v2)', fn: runL1First };
const results: { id: string; example: string; clozeEn: string; l1: string; tokens: number; issues: string[] }[] = [];

async function main() {
  console.log('═'.repeat(100));
  console.log('  L1_FIRST (v2) — Full dataset test');
  console.log(`  Dataset: ${dataset.length} test cases across 5 languages`);
  console.log(`  Model: openai/gpt-oss-120b`);
  console.log('═'.repeat(100));

  for (const tc of dataset) {
    console.log(`\n  [${tc.id}] ${tc.word} (${tc.sourceLang})`);
    console.log(`  Source: ${tc.sentence}`);

    process.stdout.write(`    ${RUNNER.name}... `);
    try {
      const result = await RUNNER.fn(tc);

      const issues: string[] = [];
      if (!result.clozeEn) issues.push('CLOZE_EN is empty');
      if (result.clozeEn && !result.clozeEn.includes('___')) issues.push('Missing blank');
      if (!result.l1) issues.push('L1 is empty');

      results.push({
        id: tc.id,
        example: result.example,
        clozeEn: result.clozeEn,
        l1: result.l1,
        tokens: result.usage.totalTokens,
        issues,
      });

      console.log(`${issues.length === 0 ? '✓' : '⚠'} (${result.usage.totalTokens}t)`);
      if (result.example) console.log(`    EXAMPLE: ${result.example}`);
      if (result.clozeEn) console.log(`    CLOZE:   ${result.clozeEn}`);
      if (result.l1) console.log(`    L1:      ${result.l1}`);
      if (issues.length) issues.forEach(i => console.log(`    ⚠ ${i}`));
    } catch (err) {
      console.log('✗ FAILED');
      results.push({ id: tc.id, example: '', clozeEn: '', l1: '', tokens: 0, issues: [`Error: ${err}`] });
    }
  }

  // Print summary table
  console.log(`\n\n${'═'.repeat(100)}`);
  console.log('  RESULTS SUMMARY');
  console.log('═'.repeat(100));
  console.log('');
  console.log('| ID | EXAMPLE (L2) | CLOZE_EN | L1 | Tokens | Issues |');
  console.log('|----|-------------|----------|----|--------|--------|');
  for (const r of results) {
    const example = r.example ? r.example.replace(/\|/g, '\\|').substring(0, 40) : '(empty)';
    const cloze = r.clozeEn ? r.clozeEn.replace(/\|/g, '\\|').substring(0, 50) : '(empty)';
    const issues = r.issues.length ? r.issues.join('; ') : 'none';
    console.log(`| ${r.id} | ${example} | ${cloze} | \`${r.l1 || ''}\` | ${r.tokens} | ${issues} |`);
  }

  const totalTokens = results.reduce((s, r) => s + r.tokens, 0);
  const emptyCount = results.filter(r => !r.clozeEn).length;
  console.log(`\nTotal tokens: ${totalTokens} | Avg tokens: ${results.length ? Math.round(totalTokens / results.length) : 0} | Empty: ${emptyCount}/${results.length}`);

  const outputPath = resolve(__dirname, 'l1-first-v2-results.json');
  writeFileSync(outputPath, JSON.stringify(results, null, 2));
  console.log(`\nResults saved to ${outputPath}`);
}

main().catch(console.error);
