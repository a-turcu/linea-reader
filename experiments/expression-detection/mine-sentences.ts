import { readdirSync, mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';
import { extractSentencesFromEpub, DATA_DIR } from './epub-extractor';
import { detectSingle } from './detect-expressions';
import type { DetectionResult, ExtractedSentence } from './types';
import type { ModelKey } from './groq';

const RESULTS_DIR = join(__dirname, 'results');

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

async function main() {
  const args = process.argv.slice(2);
  const maxPerBook = parseInt(args.find(a => a.startsWith('--max='))?.split('=')[1] || '200', 10);
  const model = (args.find(a => a.startsWith('--model='))?.split('=')[1] || 'gpt-oss-120b') as ModelKey;
  const langFilter = args.find(a => !a.startsWith('--'));

  mkdirSync(RESULTS_DIR, { recursive: true });

  // Find all EPUBs
  const epubs = readdirSync(DATA_DIR).filter(f => f.endsWith('.epub'));
  console.log(`Found ${epubs.length} EPUBs`);

  for (const epub of epubs) {
    const epubPath = join(DATA_DIR, epub);
    console.log(`\nExtracting: ${epub}`);

    const sentences = extractSentencesFromEpub(epubPath);
    if (langFilter && sentences[0]?.lang !== langFilter) {
      console.log(`  Skipping (lang: ${sentences[0]?.lang}, filter: ${langFilter})`);
      continue;
    }
    console.log(`  Total sentences: ${sentences.length}`);

    // Sample
    const sampled = shuffle(sentences).slice(0, maxPerBook);
    console.log(`  Sampled: ${sampled.length}`);

    // Run expression detection
    const results: DetectionResult[] = [];
    for (let i = 0; i < sampled.length; i++) {
      const s = sampled[i];
      const id = `${s.lang}-${String(i + 1).padStart(3, '0')}`;
      process.stdout.write(`  Detecting ${i + 1}/${sampled.length}...\r`);

      try {
        const { expressions, raw } = await detectSingle(s.tokens, s.lang, model);
        results.push({
          sentenceId: id,
          lang: s.lang,
          source: s.text,
          tokens: s.tokens,
          expressions,
          raw,
        });
      } catch (err: any) {
        console.error(`  Error on ${id}: ${err.message}`);
        // Rate limit: wait and retry once
        if (err.message.includes('429')) {
          console.log('  Rate limited, waiting 30s...');
          await new Promise(r => setTimeout(r, 30000));
          try {
            const { expressions, raw } = await detectSingle(s.tokens, s.lang, model);
            results.push({
              sentenceId: id,
              lang: s.lang,
              source: s.text,
              tokens: s.tokens,
              expressions,
              raw,
            });
          } catch (retryErr: any) {
            console.error(`  Retry failed: ${retryErr.message}`);
          }
        }
      }

      // Small delay to avoid rate limits
      await new Promise(r => setTimeout(r, 200));
    }

    // Write results
    const lang = sampled[0]?.lang || 'unknown';
    const outPath = join(RESULTS_DIR, `mined-${lang}-${epub.replace('.epub', '')}.json`);
    writeFileSync(outPath, JSON.stringify(results, null, 2));
    console.log(`\n  Wrote ${results.length} results to ${outPath}`);

    // Summary
    const withExpressions = results.filter(r => r.expressions.length > 0);
    console.log(`  Sentences with expressions: ${withExpressions.length}/${results.length}`);
  }
}

main().catch(console.error);
