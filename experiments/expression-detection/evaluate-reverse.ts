// evaluate-reverse.ts
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { join } from 'path';
import { callGroq } from './groq';
import { parseDetectionOutput } from './detect-expressions';
import { buildEnglishIdiomPrompt } from './prompt-reverse';
import type { TranslatedGoldEntry } from './prepare-dataset';
import type { ExpressionGroup, EvalMetrics } from './types';

const RESULTS_DIR = join(__dirname, 'results');
const DATASET_PATH = join(RESULTS_DIR, 'dataset-gold-translated.json');

interface ReversePrediction {
  id: string;
  lang: string;
  source: string;
  tokens: string[];
  translation: string;
  translationTokens: string[];
  alignments: [number, number][];
  // Detection in English
  englishDetected: ExpressionGroup[];
  // Mapped back to source indices
  mappedSourceIndices: number[][];
  // Gold
  gold: TranslatedGoldEntry['expressions'];
  raw: string;
}

/** Map English token indices back to source token indices via alignments */
function mapToSource(
  englishIndices: number[],
  alignments: [number, number][],
): number[] {
  const englishSet = new Set(englishIndices);
  const sourceIndices = new Set<number>();
  for (const [src, tgt] of alignments) {
    if (englishSet.has(tgt)) {
      sourceIndices.add(src);
    }
  }
  return [...sourceIndices].sort((a, b) => a - b);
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

function computeMetrics(predictions: ReversePrediction[]): EvalMetrics {
  let exactMatches = 0;
  let totalPredicted = 0;
  let totalGold = 0;
  let partialOverDetections = 0;
  let partialUnderDetections = 0;

  for (const entry of predictions) {
    totalPredicted += entry.mappedSourceIndices.length;
    totalGold += entry.gold.length;

    for (const mapped of entry.mappedSourceIndices) {
      if (mapped.length === 0) continue; // No alignment found
      const exactMatch = entry.gold.some(g => setsEqual(mapped, g.indices));
      if (exactMatch) {
        exactMatches++;
      } else {
        const overMatch = entry.gold.some(g =>
          isSuperset(mapped, g.indices) && mapped.length > g.indices.length);
        const underMatch = entry.gold.some(g =>
          isSuperset(g.indices, mapped) && mapped.length < g.indices.length);
        if (overMatch) partialOverDetections++;
        if (underMatch) partialUnderDetections++;
      }
    }
  }

  return {
    precision: totalPredicted > 0 ? exactMatches / totalPredicted : 0,
    recall: totalGold > 0 ? exactMatches / totalGold : 0,
    exactMatches,
    totalPredicted,
    totalGold,
    partialOverDetections,
    partialUnderDetections,
  };
}

function formatReport(predictions: ReversePrediction[], overall: EvalMetrics): string {
  const lines: string[] = [];
  lines.push(`# Reverse Idiom Detection Evaluation`);
  lines.push(`\nDate: ${new Date().toISOString()}`);
  lines.push(`Method: Detect idioms in English translation, map back via alignments`);
  lines.push(`Model: gpt-oss-120b, Reasoning: medium`);

  lines.push(`\n## Overall Metrics`);
  const f1 = overall.precision + overall.recall > 0
    ? 2 * overall.precision * overall.recall / (overall.precision + overall.recall) : 0;
  lines.push(`- Precision: ${(overall.precision * 100).toFixed(1)}% (${overall.exactMatches}/${overall.totalPredicted})`);
  lines.push(`- Recall: ${(overall.recall * 100).toFixed(1)}% (${overall.exactMatches}/${overall.totalGold})`);
  lines.push(`- F1: ${(f1 * 100).toFixed(1)}%`);
  lines.push(`- Over-detections (partial): ${overall.partialOverDetections}`);
  lines.push(`- Under-detections (partial): ${overall.partialUnderDetections}`);

  // Per-language
  const langs = [...new Set(predictions.map(p => p.lang))].sort();
  lines.push(`\n## Per-Language Metrics`);
  for (const lang of langs) {
    const langPreds = predictions.filter(p => p.lang === lang);
    const langMetrics = computeMetrics(langPreds);
    const langF1 = langMetrics.precision + langMetrics.recall > 0
      ? 2 * langMetrics.precision * langMetrics.recall / (langMetrics.precision + langMetrics.recall) : 0;
    lines.push(`\n### ${lang.toUpperCase()}`);
    lines.push(`- Precision: ${(langMetrics.precision * 100).toFixed(1)}% (${langMetrics.exactMatches}/${langMetrics.totalPredicted})`);
    lines.push(`- Recall: ${(langMetrics.recall * 100).toFixed(1)}% (${langMetrics.exactMatches}/${langMetrics.totalGold})`);
    lines.push(`- F1: ${(langF1 * 100).toFixed(1)}%`);
    lines.push(`- Sentences: ${langPreds.length}`);
  }

  // Detailed log
  lines.push(`\n## Detailed Log`);
  for (const pred of predictions) {
    lines.push(`\n### ${pred.id} (${pred.lang})`);
    lines.push(`Source: ${pred.source}`);
    lines.push(`Translation: ${pred.translation}`);
    lines.push(`Source tokens: ${pred.tokens.join(' ')}`);
    lines.push(`Translation tokens: ${pred.translationTokens.join(' ')}`);

    if (pred.gold.length > 0) {
      lines.push(`Gold (source indices):`);
      for (const g of pred.gold) {
        lines.push(`  [${g.indices.join(',')}] ${g.text} (${g.type}: ${g.meaning})`);
      }
    } else {
      lines.push(`Gold: (none)`);
    }

    if (pred.englishDetected.length > 0) {
      lines.push(`English detected:`);
      for (let j = 0; j < pred.englishDetected.length; j++) {
        const det = pred.englishDetected[j];
        const mapped = pred.mappedSourceIndices[j];
        const matchStatus = pred.gold.some(g => setsEqual(mapped, g.indices))
          ? 'MATCH' : 'MISS';
        lines.push(`  EN [${det.indices.join(',')}] ${det.text} (${det.annotation})`);
        lines.push(`  → SRC [${mapped.join(',')}] — ${matchStatus}`);
      }
    } else {
      lines.push(`English detected: (none)`);
    }

    const missed = pred.gold.filter(g =>
      !pred.mappedSourceIndices.some(m => setsEqual(m, g.indices)));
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
  const dataset: TranslatedGoldEntry[] = JSON.parse(readFileSync(DATASET_PATH, 'utf-8'));
  console.log(`Dataset: ${dataset.length} entries`);

  mkdirSync(RESULTS_DIR, { recursive: true });

  const predictions: ReversePrediction[] = [];

  for (let i = 0; i < dataset.length; i++) {
    const entry = dataset[i];
    process.stdout.write(`  ${i + 1}/${dataset.length} [${entry.id}]...\r`);

    try {
      const { system, user } = buildEnglishIdiomPrompt(entry.translationTokens);
      const resp = await callGroq(system, user, 'gpt-oss-120b', 'medium');
      const englishDetected = parseDetectionOutput(resp.content);

      const mappedSourceIndices = englishDetected.map(det =>
        mapToSource(det.indices, entry.alignments)
      );

      predictions.push({
        id: entry.id,
        lang: entry.lang,
        source: entry.source,
        tokens: entry.tokens,
        translation: entry.translation,
        translationTokens: entry.translationTokens,
        alignments: entry.alignments,
        englishDetected,
        mappedSourceIndices,
        gold: entry.expressions,
        raw: resp.content,
      });
    } catch (err: any) {
      console.error(`\n  Error on ${entry.id}: ${err.message}`);
      if (err.message.includes('429')) {
        await new Promise(r => setTimeout(r, 30000));
        i--; // Retry
        continue;
      }
      predictions.push({
        id: entry.id,
        lang: entry.lang,
        source: entry.source,
        tokens: entry.tokens,
        translation: entry.translation,
        translationTokens: entry.translationTokens,
        alignments: entry.alignments,
        englishDetected: [],
        mappedSourceIndices: [],
        gold: entry.expressions,
        raw: `ERROR: ${err.message}`,
      });
    }

    await new Promise(r => setTimeout(r, 200));
  }

  const overall = computeMetrics(predictions);
  const report = formatReport(predictions, overall);
  const reportPath = join(RESULTS_DIR, 'eval-reverse-en-gpt-oss-120b.md');
  writeFileSync(reportPath, report);

  const predsPath = join(RESULTS_DIR, 'predictions-reverse-en-gpt-oss-120b.json');
  writeFileSync(predsPath, JSON.stringify(predictions, null, 2));

  const f1 = overall.precision + overall.recall > 0
    ? 2 * overall.precision * overall.recall / (overall.precision + overall.recall) : 0;

  console.log(`\n=== REVERSE DETECTION RESULTS ===`);
  console.log(`Precision: ${(overall.precision * 100).toFixed(1)}%`);
  console.log(`Recall: ${(overall.recall * 100).toFixed(1)}%`);
  console.log(`F1: ${(f1 * 100).toFixed(1)}%`);
  console.log(`Exact matches: ${overall.exactMatches}/${overall.totalGold}`);
  console.log(`Report: ${reportPath}`);
}

main().catch(console.error);
