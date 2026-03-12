/**
 * JavaScript sentence splitting comparison test.
 * Tests Intl.Segmenter and sentencex against the same texts used for spaCy.
 *
 * Usage:
 *   cd tests/sentence-splitting && npm install sentencex && node js_split.mjs
 */

import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const testTexts = JSON.parse(readFileSync(join(__dirname, 'test-texts.json'), 'utf-8'));

// --- Intl.Segmenter ---

function splitIntlSegmenter(text, lang) {
  const segmenter = new Intl.Segmenter(lang, { granularity: 'sentence' });
  const segments = Array.from(segmenter.segment(text));
  return segments
    .map(s => s.segment.trim())
    .filter(s => s.length > 0);
}

// --- sentencex ---

let segmentFn;
try {
  const mod = await import('sentencex');
  segmentFn = mod.segment || mod.default;
} catch (e) {
  console.error('sentencex not installed. Run: npm install sentencex');
  console.error('Continuing with Intl.Segmenter only.\n');
}

function splitSentencex(text, lang) {
  if (!segmentFn) return null;
  try {
    // sentencex API: segment(lang, text) — lang first!
    const sentences = Array.from(segmentFn(lang, text));
    return sentences
      .map(s => s.trim())
      .filter(s => s.length > 0);
  } catch (e) {
    console.error(`sentencex error for ${lang}: ${e.message}`);
    return null;
  }
}

// --- Run tests ---

const results = {
  intlSegmenter: {},
  sentencex: {},
};

for (const [lang, texts] of Object.entries(testTexts)) {
  results.intlSegmenter[lang] = {};
  results.sentencex[lang] = {};

  for (const [testName, text] of Object.entries(texts)) {
    if (testName === 'titles') {
      // Split each title individually
      results.intlSegmenter[lang][testName] = {};
      results.sentencex[lang][testName] = {};
      for (const title of text) {
        results.intlSegmenter[lang][testName][title] = splitIntlSegmenter(title, lang);
        results.sentencex[lang][testName][title] = splitSentencex(title, lang);
      }
    } else {
      results.intlSegmenter[lang][testName] = splitIntlSegmenter(text, lang);
      results.sentencex[lang][testName] = splitSentencex(text, lang);
    }
  }
}

console.log(JSON.stringify(results, null, 2));
