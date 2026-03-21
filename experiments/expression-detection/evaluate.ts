import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { join } from 'path';
import { detectSingle, detectBatch, type TokenUsage } from './detect-expressions';
import type { GoldEntry, ExpressionGroup, EvalMetrics } from './types';
import type { ModelKey, ReasoningEffort } from './llm';

interface UsageTotals {
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
  api_calls: number;
}

const GOLD_PATH = join(__dirname, 'gold-set.json');
const RESULTS_DIR = join(__dirname, 'results');

interface PredictionEntry {
  id: string;
  lang: string;
  source: string;
  tokens: string[];
  predicted: ExpressionGroup[];
  gold: GoldEntry['expressions'];
  raw: string;
}

function setsEqual(a: number[], b: number[]): boolean {
  const sa = new Set(a);
  const sb = new Set(b);
  if (sa.size !== sb.size) return false;
  for (const x of sa) if (!sb.has(x)) return false;
  return true;
}

function isSuperset(a: number[], b: number[]): boolean {
  const sa = new Set(a);
  for (const x of b) if (!sa.has(x)) return false;
  return true;
}

function computeMetrics(predictions: PredictionEntry[]): EvalMetrics {
  let exactMatches = 0;
  let totalPredicted = 0;
  let totalGold = 0;
  let partialOverDetections = 0;
  let partialUnderDetections = 0;

  for (const entry of predictions) {
    totalPredicted += entry.predicted.length;
    totalGold += entry.gold.length;

    for (const pred of entry.predicted) {
      const exactMatch = entry.gold.some(g => setsEqual(pred.indices, g.indices));
      if (exactMatch) {
        exactMatches++;
      } else {
        const overMatch = entry.gold.some(g => isSuperset(pred.indices, g.indices) && pred.indices.length > g.indices.length);
        const underMatch = entry.gold.some(g => isSuperset(g.indices, pred.indices) && pred.indices.length < g.indices.length);
        if (overMatch) partialOverDetections++;
        if (underMatch) partialUnderDetections++;
      }
    }
  }

  // Relaxed matching: count predictions that are supersets of gold with at most 2 extra tokens
  let relaxedMatches = exactMatches;
  for (const entry of predictions) {
    for (const pred of entry.predicted) {
      // Skip if already an exact match
      if (entry.gold.some(g => setsEqual(pred.indices, g.indices))) continue;
      // Check if it's a close superset of any gold expression
      const closeOverMatch = entry.gold.some(g =>
        isSuperset(pred.indices, g.indices) &&
        pred.indices.length > g.indices.length &&
        pred.indices.length - g.indices.length <= 2
      );
      if (closeOverMatch) relaxedMatches++;
    }
  }

  const relaxedPrecision = totalPredicted > 0 ? relaxedMatches / totalPredicted : 0;
  const relaxedRecall = totalGold > 0 ? relaxedMatches / totalGold : 0;
  const relaxedF1 = relaxedPrecision + relaxedRecall > 0
    ? 2 * relaxedPrecision * relaxedRecall / (relaxedPrecision + relaxedRecall) : 0;

  return {
    precision: totalPredicted > 0 ? exactMatches / totalPredicted : 0,
    recall: totalGold > 0 ? exactMatches / totalGold : 0,
    exactMatches,
    totalPredicted,
    totalGold,
    partialOverDetections,
    partialUnderDetections,
    relaxedMatches,
    relaxedPrecision,
    relaxedRecall,
    relaxedF1,
  };
}

async function runSingle(
  goldEntries: GoldEntry[],
  model: ModelKey,
  promptVersion: string = 'v5',
  reasoning: ReasoningEffort = 'none',
  translations?: Map<string, string>,
): Promise<{ predictions: PredictionEntry[]; usage: UsageTotals }> {
  const predictions: PredictionEntry[] = [];
  const usage: UsageTotals = { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0, api_calls: 0 };

  for (let i = 0; i < goldEntries.length; i++) {
    const entry = goldEntries[i];
    process.stdout.write(`  Single ${i + 1}/${goldEntries.length}...\r`);
    const translation = translations?.get(entry.id);

    try {
      const result = await detectSingle(entry.tokens, entry.lang, model, promptVersion as any, reasoning, translation);
      usage.prompt_tokens += result.usage.prompt_tokens;
      usage.completion_tokens += result.usage.completion_tokens;
      usage.total_tokens += result.usage.total_tokens;
      usage.api_calls++;
      predictions.push({
        id: entry.id,
        lang: entry.lang,
        source: entry.source,
        tokens: entry.tokens,
        predicted: result.expressions,
        gold: entry.expressions,
        raw: result.raw,
      });
    } catch (err: any) {
      console.error(`  Error on ${entry.id}: ${err.message}`);
      if (err.message.includes('429')) {
        await new Promise(r => setTimeout(r, 30000));
        try {
          const result = await detectSingle(entry.tokens, entry.lang, model, promptVersion as any, reasoning, translation);
          usage.prompt_tokens += result.usage.prompt_tokens;
          usage.completion_tokens += result.usage.completion_tokens;
          usage.total_tokens += result.usage.total_tokens;
          usage.api_calls++;
          predictions.push({
            id: entry.id,
            lang: entry.lang,
            source: entry.source,
            tokens: entry.tokens,
            predicted: result.expressions,
            gold: entry.expressions,
            raw: result.raw,
          });
          await new Promise(r => setTimeout(r, 200));
          continue;
        } catch { /* fall through to placeholder */ }
      }
      // Insert placeholder so skipped entries still count toward recall
      predictions.push({
        id: entry.id,
        lang: entry.lang,
        source: entry.source,
        tokens: entry.tokens,
        predicted: [],
        gold: entry.expressions,
        raw: `ERROR: ${err.message}`,
      });
    }

    await new Promise(r => setTimeout(r, 200));
  }

  return { predictions, usage };
}

async function runBatched(
  goldEntries: GoldEntry[],
  batchSize: number,
  model: ModelKey,
): Promise<PredictionEntry[]> {
  const predictions: PredictionEntry[] = [];

  for (let i = 0; i < goldEntries.length; i += batchSize) {
    const batch = goldEntries.slice(i, i + batchSize);
    const batchNum = Math.floor(i / batchSize) + 1;
    const totalBatches = Math.ceil(goldEntries.length / batchSize);
    process.stdout.write(`  Batch ${batchNum}/${totalBatches}...\r`);

    try {
      const sentences = batch.map(e => ({ tokens: e.tokens, lang: e.lang, id: e.id }));
      const { expressions, raw } = await detectBatch(sentences, model);

      for (let j = 0; j < batch.length; j++) {
        predictions.push({
          id: batch[j].id,
          lang: batch[j].lang,
          source: batch[j].source,
          tokens: batch[j].tokens,
          predicted: expressions[j] || [],
          gold: batch[j].expressions,
          raw: j === 0 ? raw : '(see batch leader)',
        });
      }
    } catch (err: any) {
      console.error(`  Error on batch ${batchNum}: ${err.message}`);
      if (err.message.includes('429')) {
        await new Promise(r => setTimeout(r, 30000));
        try {
          const sentences = batch.map(e => ({ tokens: e.tokens, lang: e.lang, id: e.id }));
          const { expressions, raw } = await detectBatch(sentences, model);
          for (let j = 0; j < batch.length; j++) {
            predictions.push({
              id: batch[j].id,
              lang: batch[j].lang,
              source: batch[j].source,
              tokens: batch[j].tokens,
              predicted: expressions[j] || [],
              gold: batch[j].expressions,
              raw: j === 0 ? raw : '(see batch leader)',
            });
          }
          await new Promise(r => setTimeout(r, 500));
          continue;
        } catch { /* fall through to placeholders */ }
      }
      // Insert placeholders for all sentences in failed batch
      for (const entry of batch) {
        predictions.push({
          id: entry.id,
          lang: entry.lang,
          source: entry.source,
          tokens: entry.tokens,
          predicted: [],
          gold: entry.expressions,
          raw: `ERROR: ${err.message}`,
        });
      }
    }

    await new Promise(r => setTimeout(r, 500));
  }

  return predictions;
}

function formatReport(
  mode: string,
  predictions: PredictionEntry[],
  overall: EvalMetrics,
  usage?: UsageTotals,
): string {
  const lines: string[] = [];
  lines.push(`# Expression Detection Evaluation: ${mode}`);
  lines.push(`\nDate: ${new Date().toISOString()}`);

  // Token usage
  if (usage && usage.api_calls > 0) {
    lines.push(`\n## Token Usage`);
    lines.push(`- API calls: ${usage.api_calls}`);
    lines.push(`- Prompt tokens: ${usage.prompt_tokens.toLocaleString()}`);
    lines.push(`- Completion tokens: ${usage.completion_tokens.toLocaleString()}`);
    lines.push(`- Total tokens: ${usage.total_tokens.toLocaleString()}`);
    lines.push(`- Avg tokens/call: ${Math.round(usage.total_tokens / usage.api_calls).toLocaleString()}`);
  }

  // Overall metrics
  lines.push(`\n## Overall Metrics`);
  lines.push(`- Precision: ${(overall.precision * 100).toFixed(1)}% (${overall.exactMatches}/${overall.totalPredicted})`);
  lines.push(`- Recall: ${(overall.recall * 100).toFixed(1)}% (${overall.exactMatches}/${overall.totalGold})`);
  lines.push(`- Over-detections (partial): ${overall.partialOverDetections}`);
  lines.push(`- Under-detections (partial): ${overall.partialUnderDetections}`);
  const f1 = overall.precision + overall.recall > 0
    ? 2 * overall.precision * overall.recall / (overall.precision + overall.recall) : 0;
  lines.push(`- F1: ${(f1 * 100).toFixed(1)}%`);
  lines.push(`- Relaxed Precision: ${(overall.relaxedPrecision * 100).toFixed(1)}% (${overall.relaxedMatches}/${overall.totalPredicted})`);
  lines.push(`- Relaxed Recall: ${(overall.relaxedRecall * 100).toFixed(1)}% (${overall.relaxedMatches}/${overall.totalGold})`);
  lines.push(`- Relaxed F1: ${(overall.relaxedF1 * 100).toFixed(1)}%`);

  // Per-language breakdown
  const langs = [...new Set(predictions.map(p => p.lang))].sort();
  lines.push(`\n## Per-Language Metrics`);
  for (const lang of langs) {
    const langPreds = predictions.filter(p => p.lang === lang);
    const langMetrics = computeMetrics(langPreds);
    lines.push(`\n### ${lang.toUpperCase()}`);
    lines.push(`- Precision: ${(langMetrics.precision * 100).toFixed(1)}% (${langMetrics.exactMatches}/${langMetrics.totalPredicted})`);
    lines.push(`- Recall: ${(langMetrics.recall * 100).toFixed(1)}% (${langMetrics.exactMatches}/${langMetrics.totalGold})`);
    lines.push(`- Sentences: ${langPreds.length}`);
    const langF1 = langMetrics.precision + langMetrics.recall > 0
      ? 2 * langMetrics.precision * langMetrics.recall / (langMetrics.precision + langMetrics.recall) : 0;
    lines.push(`- F1: ${(langF1 * 100).toFixed(1)}%`);
    lines.push(`- Relaxed Precision: ${(langMetrics.relaxedPrecision * 100).toFixed(1)}%`);
    lines.push(`- Relaxed Recall: ${(langMetrics.relaxedRecall * 100).toFixed(1)}%`);
    lines.push(`- Relaxed F1: ${(langMetrics.relaxedF1 * 100).toFixed(1)}%`);
  }

  // Detailed log
  lines.push(`\n## Detailed Log`);
  for (const pred of predictions) {
    lines.push(`\n### ${pred.id} (${pred.lang})`);
    lines.push(`Source: ${pred.source}`);
    lines.push(`Tokens: ${pred.tokens.join(' ')}`);

    if (pred.gold.length > 0) {
      lines.push(`Gold:`);
      for (const g of pred.gold) {
        lines.push(`  [${g.indices.join(',')}] ${g.text} (${g.type}: ${g.meaning})`);
      }
    } else {
      lines.push(`Gold: (none)`);
    }

    if (pred.predicted.length > 0) {
      lines.push(`Predicted:`);
      for (const p of pred.predicted) {
        const matchStatus = pred.gold.some(g => setsEqual(p.indices, g.indices))
          ? 'MATCH' : 'MISS';
        lines.push(`  [${p.indices.join(',')}] ${p.text} (${p.annotation}) — ${matchStatus}`);
      }
    } else {
      lines.push(`Predicted: (none)`);
    }

    // Missed gold expressions
    const missed = pred.gold.filter(g => !pred.predicted.some(p => setsEqual(p.indices, g.indices)));
    if (missed.length > 0) {
      lines.push(`Missed:`);
      for (const m of missed) {
        lines.push(`  [${m.indices.join(',')}] ${m.text} (${m.type}: ${m.meaning})`);
      }
    }
  }

  return lines.join('\n');
}

async function main() {
  const args = process.argv.slice(2);
  const mode = args.find(a => a.startsWith('--mode='))?.split('=')[1] || 'single';
  const model = (args.find(a => a.startsWith('--model='))?.split('=')[1] || 'gpt-oss-120b') as ModelKey;
  const promptVersion = args.find(a => a.startsWith('--prompt='))?.split('=')[1] || 'v5';
  const reasoning = (args.find(a => a.startsWith('--reasoning='))?.split('=')[1] || 'none') as ReasoningEffort;

  // Load gold set
  let goldEntries: GoldEntry[];
  try {
    goldEntries = JSON.parse(readFileSync(GOLD_PATH, 'utf-8'));
  } catch {
    console.error(`Gold set not found at ${GOLD_PATH}. Run mine-sentences.ts first and create gold-set.json.`);
    process.exit(1);
  }

  console.log(`Gold set: ${goldEntries.length} entries`);
  console.log(`Mode: ${mode}, Model: ${model}, Prompt: ${promptVersion}, Reasoning: ${reasoning}`);

  // Load translations for v6t
  let translations: Map<string, string> | undefined;
  if (promptVersion === 'v6t') {
    const translatedPath = join(__dirname, 'results', 'dataset-gold-translated.json');
    try {
      const translated = JSON.parse(readFileSync(translatedPath, 'utf-8'));
      translations = new Map(translated.map((e: any) => [e.id, e.translation]));
      const before = goldEntries.length;
      goldEntries = goldEntries.filter(e => translations!.has(e.id));
      if (goldEntries.length < before) {
        console.log(`v6t: skipped ${before - goldEntries.length} entries without translations (${goldEntries.length} remaining)`);
      }
    } catch {
      console.error(`Translation dataset not found at ${translatedPath}. Required for v6t.`);
      process.exit(1);
    }
  }

  mkdirSync(RESULTS_DIR, { recursive: true });

  let predictions: PredictionEntry[];
  let usage: UsageTotals | undefined;
  if (mode === 'single') {
    const result = await runSingle(goldEntries, model, promptVersion, reasoning, translations);
    predictions = result.predictions;
    usage = result.usage;
  } else if (mode.startsWith('batch-')) {
    const batchSize = parseInt(mode.split('-')[1], 10);
    predictions = await runBatched(goldEntries, batchSize, model);
  } else {
    console.error(`Unknown mode: ${mode}. Use --mode=single, --mode=batch-5, or --mode=batch-10`);
    process.exit(1);
  }

  const overall = computeMetrics(predictions);

  // Write report
  const label = reasoning === 'none' ? `${mode}-${promptVersion}` : `${mode}-${promptVersion}-r${reasoning}`;
  const report = formatReport(label, predictions, overall, usage);
  const reportPath = join(RESULTS_DIR, `eval-${label}-${model}.md`);
  writeFileSync(reportPath, report);
  console.log(`\nReport written to ${reportPath}`);

  // Print summary
  console.log(`\n=== ${label.toUpperCase()} RESULTS ===`);
  console.log(`Precision: ${(overall.precision * 100).toFixed(1)}%`);
  console.log(`Recall: ${(overall.recall * 100).toFixed(1)}%`);
  const f1Summary = overall.precision + overall.recall > 0
    ? 2 * overall.precision * overall.recall / (overall.precision + overall.recall) : 0;
  console.log(`F1: ${(f1Summary * 100).toFixed(1)}%`);
  console.log(`Exact matches: ${overall.exactMatches}/${overall.totalGold}`);
  console.log(`Relaxed — P: ${(overall.relaxedPrecision * 100).toFixed(1)}% R: ${(overall.relaxedRecall * 100).toFixed(1)}% F1: ${(overall.relaxedF1 * 100).toFixed(1)}%`);
  if (usage && usage.api_calls > 0) {
    console.log(`Tokens — prompt: ${usage.prompt_tokens.toLocaleString()}, completion: ${usage.completion_tokens.toLocaleString()}, total: ${usage.total_tokens.toLocaleString()} (${usage.api_calls} calls, avg ${Math.round(usage.total_tokens / usage.api_calls)}/call)`);
  }

  // Write predictions JSON for further analysis
  const predsPath = join(RESULTS_DIR, `predictions-${label}-${model}.json`);
  writeFileSync(predsPath, JSON.stringify(predictions, null, 2));
}

main().catch(console.error);
