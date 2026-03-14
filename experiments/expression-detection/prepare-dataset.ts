// prepare-dataset.ts
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
import { join } from 'path';
import { translateSentence } from './translate';
import { alignTokens } from './align';
import type { GoldEntry, GoldExpression } from './types';

const GOLD_PATH = join(__dirname, 'gold-set.json');
const RESULTS_DIR = join(__dirname, 'results');
const DATASET_PATH = join(RESULTS_DIR, 'dataset-gold-translated.json');

export interface TranslatedGoldEntry {
  id: string;
  lang: string;
  source: string;
  tokens: string[];
  expressions: GoldExpression[];
  translation: string;
  translationTokens: string[];
  alignments: [number, number][]; // [srcIdx, tgtIdx]
}

async function main() {
  const goldEntries: GoldEntry[] = JSON.parse(readFileSync(GOLD_PATH, 'utf-8'));
  mkdirSync(RESULTS_DIR, { recursive: true });

  // Resume from partial dataset if it exists
  let dataset: TranslatedGoldEntry[] = [];
  const completedIds = new Set<string>();
  if (existsSync(DATASET_PATH)) {
    dataset = JSON.parse(readFileSync(DATASET_PATH, 'utf-8'));
    for (const entry of dataset) completedIds.add(entry.id);
    console.log(`Resuming: ${completedIds.size}/${goldEntries.length} already done`);
  }

  for (let i = 0; i < goldEntries.length; i++) {
    const entry = goldEntries[i];
    if (completedIds.has(entry.id)) continue;

    process.stdout.write(`  ${i + 1}/${goldEntries.length} [${entry.id}]...`);

    try {
      // Step 1: Translate
      const { translation, translationTokens } = await translateSentence(entry.source, entry.lang);
      await new Promise(r => setTimeout(r, 200));

      // Step 2: Align
      const alignments = await alignTokens(entry.tokens, translationTokens, entry.lang);
      await new Promise(r => setTimeout(r, 200));

      dataset.push({
        ...entry,
        translation,
        translationTokens,
        alignments,
      });

      process.stdout.write(` "${translation.slice(0, 50)}..."\n`);
    } catch (err: any) {
      console.error(`\n  Error on ${entry.id}: ${err.message}`);
      if (err.message.includes('429')) {
        console.log('  Rate limited, waiting 30s...');
        await new Promise(r => setTimeout(r, 30000));
        i--; // Retry this entry
        continue;
      }
      // Skip on non-rate-limit errors
    }

    // Save after every 10 entries (resume-safe)
    if (dataset.length % 10 === 0) {
      writeFileSync(DATASET_PATH, JSON.stringify(dataset, null, 2));
    }
  }

  // Final save
  writeFileSync(DATASET_PATH, JSON.stringify(dataset, null, 2));
  console.log(`\nDataset saved: ${dataset.length} entries → ${DATASET_PATH}`);
}

main().catch(console.error);
