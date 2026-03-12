/**
 * Quick smoke test: verify all API keys work.
 * Usage: npx tsx experiments/llm-alignment/testApis.ts
 */
import { callLLM, ALL_MODEL_KEYS, type ModelKey } from './llm';

async function main() {
  const testModels: ModelKey[] = ['gpt-5-mini', 'deepseek-reasoner', 'mistral-large-3', 'qwen3-235b', 'qwen3.5-397b'];
  for (const model of testModels) {
    process.stdout.write(`${model}... `);
    try {
      const start = performance.now();
      const resp = await callLLM(
        'You are a word alignment tool.',
        'Align: Source (nl): Ik eet brood\nTarget (en): I eat bread',
        model,
      );
      const ms = Math.round(performance.now() - start);
      console.log(`OK (${ms}ms, ${resp.usage.prompt_tokens}+${resp.usage.completion_tokens}tok)`);
      console.log(`  → ${resp.content.replace(/\n/g, ' | ').slice(0, 120)}`);
    } catch (e: any) {
      console.log(`FAILED: ${e.message.slice(0, 150)}`);
    }
  }
}

main();
