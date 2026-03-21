import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { join } from 'path';
import { verifyCandidate } from './verify';
import type { GoldEntry, ExpressionGroup } from './types';
import type { ReasoningEffort } from './llm';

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

function computeMetrics(predictions: PredictionEntry[]) {
  let exactMatches = 0;
  let totalPredicted = 0;
  let totalGold = 0;

  for (const entry of predictions) {
    totalPredicted += entry.predicted.length;
    totalGold += entry.gold.length;
    for (const pred of entry.predicted) {
      if (entry.gold.some(g => setsEqual(pred.indices, g.indices))) exactMatches++;
    }
  }

  let relaxedMatches = exactMatches;
  for (const entry of predictions) {
    for (const pred of entry.predicted) {
      if (entry.gold.some(g => setsEqual(pred.indices, g.indices))) continue;
      if (entry.gold.some(g =>
        isSuperset(pred.indices, g.indices) &&
        pred.indices.length > g.indices.length &&
        pred.indices.length - g.indices.length <= 2
      )) relaxedMatches++;
    }
  }

  const p = totalPredicted > 0 ? exactMatches / totalPredicted : 0;
  const r = totalGold > 0 ? exactMatches / totalGold : 0;
  const f1 = p + r > 0 ? 2 * p * r / (p + r) : 0;
  const rp = totalPredicted > 0 ? relaxedMatches / totalPredicted : 0;
  const rr = totalGold > 0 ? relaxedMatches / totalGold : 0;
  const rf1 = rp + rr > 0 ? 2 * rp * rr / (rp + rr) : 0;

  return { p, r, f1, rp, rr, rf1, exactMatches, relaxedMatches, totalPredicted, totalGold };
}

async function main() {
  const reasoning = (process.argv.find(a => a.startsWith('--reasoning='))?.split('=')[1] || 'medium') as ReasoningEffort;

  // Load cleaned gold set
  const gold: GoldEntry[] = JSON.parse(readFileSync(GOLD_PATH, 'utf-8'));
  const goldMap = new Map(gold.map(e => [e.id, e]));

  // Load existing predictions (configurable via --predictions= or default)
  const predsArg = process.argv.find(a => a.startsWith('--predictions='))?.split('=')[1];
  const predsPath = predsArg
    ? join(RESULTS_DIR, predsArg)
    : join(RESULTS_DIR, 'predictions-single-v6t-rmedium-gpt-oss-120b.json');
  console.log(`Loading predictions from: ${predsPath}`);
  const preds: PredictionEntry[] = JSON.parse(readFileSync(predsPath, 'utf-8'));

  // Load translations
  const translatedPath = join(RESULTS_DIR, 'dataset-gold-translated.json');
  const translated = JSON.parse(readFileSync(translatedPath, 'utf-8'));
  const translationMap = new Map<string, string>(translated.map((e: any) => [e.id, e.translation]));

  // Remap gold to cleaned version and filter to entries with translations
  const entries = preds
    .filter(p => goldMap.has(p.id))
    .map(p => ({ ...p, gold: goldMap.get(p.id)!.expressions }));

  // Count candidates to verify
  const totalCandidates = entries.reduce((s, e) => s + e.predicted.length, 0);
  console.log(`Entries: ${entries.length}, Total candidates to verify: ${totalCandidates}`);

  // Pre-verification metrics
  const pre = computeMetrics(entries);
  console.log(`\nPRE-VERIFICATION:`);
  console.log(`  Strict:  P=${(pre.p*100).toFixed(1)}% R=${(pre.r*100).toFixed(1)}% F1=${(pre.f1*100).toFixed(1)}%`);
  console.log(`  Relaxed: P=${(pre.rp*100).toFixed(1)}% R=${(pre.rr*100).toFixed(1)}% F1=${(pre.rf1*100).toFixed(1)}%`);

  // Run verification
  const verifiedEntries: PredictionEntry[] = [];
  let kept = 0, rejected = 0;
  const verifyLog: { id: string; phrase: string; keep: boolean; reason: string }[] = [];

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const translation = translationMap.get(entry.id);
    const verifiedPredictions: ExpressionGroup[] = [];

    for (const pred of entry.predicted) {
      process.stdout.write(`  Verifying ${i + 1}/${entries.length} (${kept} kept, ${rejected} rejected)...\r`);

      try {
        const result = await verifyCandidate(
          entry.tokens, entry.lang, translation, pred.indices, reasoning,
        );

        verifyLog.push({
          id: entry.id,
          phrase: pred.text,
          keep: result.keep,
          reason: result.reason,
        });

        if (result.keep) {
          verifiedPredictions.push(pred);
          kept++;
        } else {
          rejected++;
        }
      } catch (err: any) {
        console.error(`  Verify error on ${entry.id} "${pred.text}": ${err.message}`);
        if (err.message.includes('429')) {
          await new Promise(r => setTimeout(r, 30000));
          try {
            const result = await verifyCandidate(
              entry.tokens, entry.lang, translation, pred.indices, reasoning,
            );
            verifyLog.push({ id: entry.id, phrase: pred.text, keep: result.keep, reason: result.reason });
            if (result.keep) { verifiedPredictions.push(pred); kept++; } else { rejected++; }
          } catch {
            // Fail-open: keep candidate
            verifiedPredictions.push(pred);
            kept++;
          }
        } else {
          // Fail-open
          verifiedPredictions.push(pred);
          kept++;
        }
      }

      await new Promise(r => setTimeout(r, 200));
    }

    verifiedEntries.push({ ...entry, predicted: verifiedPredictions });
  }

  console.log(`\nVerification complete: ${kept} kept, ${rejected} rejected out of ${totalCandidates}`);

  // Post-verification metrics
  const post = computeMetrics(verifiedEntries);
  console.log(`\nPOST-VERIFICATION:`);
  console.log(`  Strict:  P=${(post.p*100).toFixed(1)}% R=${(post.r*100).toFixed(1)}% F1=${(post.f1*100).toFixed(1)}%`);
  console.log(`  Relaxed: P=${(post.rp*100).toFixed(1)}% R=${(post.rr*100).toFixed(1)}% F1=${(post.rf1*100).toFixed(1)}%`);

  console.log(`\nDELTA:`);
  console.log(`  Strict P: ${((post.p - pre.p)*100).toFixed(1)}pp, R: ${((post.r - pre.r)*100).toFixed(1)}pp, F1: ${((post.f1 - pre.f1)*100).toFixed(1)}pp`);
  console.log(`  Relaxed P: ${((post.rp - pre.rp)*100).toFixed(1)}pp, R: ${((post.rr - pre.rr)*100).toFixed(1)}pp, F1: ${((post.rf1 - pre.rf1)*100).toFixed(1)}pp`);

  // Save verification log
  mkdirSync(RESULTS_DIR, { recursive: true });
  const sourceLabel = predsArg?.replace('predictions-', '').replace('.json', '') || 'v6t-rmedium-gpt-oss-120b';
  const logPath = join(RESULTS_DIR, `verify-log-${sourceLabel}.json`);
  writeFileSync(logPath, JSON.stringify(verifyLog, null, 2));

  // Save detailed report
  const reportLines: string[] = [];
  reportLines.push('# Two-Pass Verification Results');
  reportLines.push(`\nDate: ${new Date().toISOString()}`);
  reportLines.push(`Reasoning: ${reasoning}`);
  reportLines.push(`\n## Metrics`);
  reportLines.push(`\n| | Strict P | Strict R | Strict F1 | Relaxed P | Relaxed R | Relaxed F1 |`);
  reportLines.push(`|---|---|---|---|---|---|---|`);
  reportLines.push(`| Pre-verify | ${(pre.p*100).toFixed(1)}% | ${(pre.r*100).toFixed(1)}% | ${(pre.f1*100).toFixed(1)}% | ${(pre.rp*100).toFixed(1)}% | ${(pre.rr*100).toFixed(1)}% | ${(pre.rf1*100).toFixed(1)}% |`);
  reportLines.push(`| Post-verify | ${(post.p*100).toFixed(1)}% | ${(post.r*100).toFixed(1)}% | ${(post.f1*100).toFixed(1)}% | ${(post.rp*100).toFixed(1)}% | ${(post.rr*100).toFixed(1)}% | ${(post.rf1*100).toFixed(1)}% |`);
  reportLines.push(`\n## Verification Summary`);
  reportLines.push(`- Candidates: ${totalCandidates}`);
  reportLines.push(`- Kept: ${kept} (${(kept/totalCandidates*100).toFixed(0)}%)`);
  reportLines.push(`- Rejected: ${rejected} (${(rejected/totalCandidates*100).toFixed(0)}%)`);

  // Log rejected candidates with context
  reportLines.push(`\n## Rejected Candidates`);
  for (const log of verifyLog.filter(l => !l.keep)) {
    const entry = entries.find(e => e.id === log.id);
    const wasCorrect = entry?.gold.some(g => setsEqual(g.indices, entry.predicted.find(p => p.text === log.phrase)?.indices ?? []));
    reportLines.push(`\n### ${log.id}: "${log.phrase}" ${wasCorrect ? '⚠️ FALSE REJECT' : '✓ CORRECT REJECT'}`);
    reportLines.push(`Reason: ${log.reason}`);
  }

  // Log kept candidates that are false positives
  reportLines.push(`\n## Remaining False Positives (kept but wrong)`);
  for (const entry of verifiedEntries) {
    for (const pred of entry.predicted) {
      const isMatch = entry.gold.some(g => setsEqual(pred.indices, g.indices));
      const isRelaxed = entry.gold.some(g => isSuperset(pred.indices, g.indices) && pred.indices.length > g.indices.length && pred.indices.length - g.indices.length <= 2);
      if (!isMatch && !isRelaxed) {
        const log = verifyLog.find(l => l.id === entry.id && l.phrase === pred.text);
        reportLines.push(`- ${entry.id}: "${pred.text}" (${pred.annotation}) — ${log?.reason.slice(0, 80)}...`);
      }
    }
  }

  const reportPath = join(RESULTS_DIR, `eval-verify-${sourceLabel}.md`);
  writeFileSync(reportPath, reportLines.join('\n'));
  console.log(`\nReport: ${reportPath}`);
  console.log(`Log: ${logPath}`);
}

main().catch(console.error);
