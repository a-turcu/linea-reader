/**
 * Run word/expression definition experiment.
 *
 * Usage: npx tsx experiments/word-definition/run.ts
 *
 * Calls gpt-oss-120b with low reasoning effort for each test case,
 * outputs structured results for qualitative evaluation.
 */

import { callGroq } from './groq';
import { buildWordPrompt, buildExpressionPrompt } from './prompts';
import { TEST_CASES, type TestCase } from './test-cases';
import { writeFileSync } from 'fs';
import { resolve } from 'path';

interface Result {
  testCase: TestCase;
  output: string;
  tokens: { prompt: number; completion: number; reasoning?: number };
  latencyMs: number;
}

async function runCase(tc: TestCase): Promise<Result> {
  const { system, user } =
    tc.type === 'word'
      ? buildWordPrompt(tc.target, tc.alignedTranslation, tc.sentence, tc.sentenceTranslation, tc.lang)
      : buildExpressionPrompt(tc.target, tc.alignedTranslation, tc.sentence, tc.sentenceTranslation, tc.lang);

  const start = Date.now();
  const resp = await callGroq(system, user, 'medium');
  const latencyMs = Date.now() - start;

  return {
    testCase: tc,
    output: resp.content,
    tokens: {
      prompt: resp.usage.prompt_tokens,
      completion: resp.usage.completion_tokens,
      reasoning: resp.usage.reasoning_tokens,
    },
    latencyMs,
  };
}

function formatResult(r: Result): string {
  const header = `${'='.repeat(70)}
[${r.testCase.id}] ${r.testCase.type.toUpperCase()}: "${r.testCase.target}" → "${r.testCase.alignedTranslation}"
Sentence: ${r.testCase.sentence}
Translation: ${r.testCase.sentenceTranslation}
Test note: ${r.testCase.note}
${'─'.repeat(70)}`;

  const footer = `── tokens: ${r.tokens.prompt}→${r.tokens.completion}${r.tokens.reasoning ? ` (${r.tokens.reasoning} reasoning)` : ''} | ${r.latencyMs}ms`;

  return `${header}\n${r.output}\n${footer}`;
}

async function main() {
  console.log(`Running ${TEST_CASES.length} definition test cases...\n`);

  const results: Result[] = [];
  let totalPrompt = 0;
  let totalCompletion = 0;

  // Run sequentially to avoid rate limits
  for (const tc of TEST_CASES) {
    process.stdout.write(`  ${tc.id} (${tc.type}: "${tc.target}")...`);
    try {
      const result = await runCase(tc);
      results.push(result);
      totalPrompt += result.tokens.prompt;
      totalCompletion += result.tokens.completion;
      console.log(` ✓ ${result.latencyMs}ms`);
    } catch (err) {
      console.log(` ✗ ${err instanceof Error ? err.message : err}`);
    }

    // Small delay between calls
    await new Promise(r => setTimeout(r, 500));
  }

  // Print all results
  console.log('\n' + '═'.repeat(70));
  console.log('RESULTS');
  console.log('═'.repeat(70) + '\n');

  for (const r of results) {
    console.log(formatResult(r));
    console.log('');
  }

  // Summary
  console.log('═'.repeat(70));
  console.log('SUMMARY');
  console.log('═'.repeat(70));
  console.log(`Total cases: ${results.length}/${TEST_CASES.length}`);
  console.log(`Total tokens: ${totalPrompt} prompt + ${totalCompletion} completion`);
  console.log(`Avg latency: ${Math.round(results.reduce((s, r) => s + r.latencyMs, 0) / results.length)}ms`);

  // Save results to file
  const outputPath = resolve(__dirname, 'results.txt');
  const output = results.map(formatResult).join('\n\n') +
    `\n\n${'═'.repeat(70)}\nSUMMARY: ${results.length} cases, ${totalPrompt}+${totalCompletion} tokens\n`;
  writeFileSync(outputPath, output);
  console.log(`\nResults saved to ${outputPath}`);
}

main().catch(console.error);
