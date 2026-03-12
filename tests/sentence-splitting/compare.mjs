/**
 * Compare sentence splitting results across spaCy, Intl.Segmenter, sentencex, and LLM.
 *
 * Usage:
 *   cd tests/sentence-splitting
 *   node compare.mjs
 */

import { readFileSync, existsSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));

function loadJSON(file, label) {
  const path = join(__dirname, file);
  if (!existsSync(path)) {
    console.error(`Missing ${file}. Run the corresponding script first.`);
    return null;
  }
  return JSON.parse(readFileSync(path, 'utf-8'));
}

const spacyResults = loadJSON('spacy-results.json', 'spaCy');
const jsResults = loadJSON('js-results.json', 'JS');
const llmResults = loadJSON('llm-results.json', 'LLM');

if (!spacyResults || !jsResults) process.exit(1);

const LANG_NAMES = { nl: 'Dutch', it: 'Italian', de: 'German', fr: 'French', es: 'Spanish' };
const RESET = '\x1b[0m';
const GREEN = '\x1b[32m';
const RED = '\x1b[31m';
const YELLOW = '\x1b[33m';
const CYAN = '\x1b[36m';
const BOLD = '\x1b[1m';
const DIM = '\x1b[2m';
const MAGENTA = '\x1b[35m';

let totalTests = 0;
let agreements = 0;
let disagreements = 0;

// Track per-method quality scores (how often each method produces the "best" split)
const qualityNotes = [];

function compareSentences(spacy, intl, sntx, llm, label) {
  totalTests++;

  const methods = { spaCy: spacy, 'Intl.Segmenter': intl };
  if (sntx) methods['sentencex'] = sntx;
  if (llm) methods['LLM'] = llm;

  // Check if all agree
  const allArrays = Object.values(methods);
  const allSame = allArrays.every(arr => arrEq(arr, spacy));

  if (allSame) {
    agreements++;
    return;
  }

  disagreements++;
  console.log(`\n${YELLOW}--- ${label} ---${RESET}`);

  // Show each method with color coding against spaCy as reference
  for (const [name, sentences] of Object.entries(methods)) {
    const color = name === 'spaCy' ? DIM
      : name === 'LLM' ? MAGENTA
      : name === 'sentencex' ? CYAN
      : DIM;

    console.log(`${color}${name} (${sentences.length}):${RESET}`);
    sentences.forEach((s, i) => {
      if (name === 'spaCy') {
        console.log(`  ${i + 1}. ${s}`);
      } else {
        const match = spacy[i] === s;
        const prefix = match ? GREEN : RED;
        console.log(`  ${prefix}${i + 1}. ${s}${RESET}`);
      }
    });
  }
}

function arrEq(a, b) {
  if (!a || !b) return false;
  if (a.length !== b.length) return false;
  return a.every((v, i) => v === b[i]);
}

console.log(`${BOLD}Sentence Splitting Comparison: spaCy vs Intl.Segmenter vs sentencex vs LLM${RESET}`);
console.log(`${'='.repeat(75)}\n`);

for (const lang of Object.keys(spacyResults)) {
  console.log(`\n${BOLD}${CYAN}=== ${LANG_NAMES[lang] || lang} (${lang}) ===${RESET}`);

  const spacyLang = spacyResults[lang];
  const intlLang = jsResults.intlSegmenter[lang];
  const sntxLang = jsResults.sentencex?.[lang];
  const llmLang = llmResults?.[lang];

  for (const testName of Object.keys(spacyLang)) {
    if (testName === 'titles') {
      const spacyTitles = spacyLang[testName];
      const intlTitles = intlLang[testName];
      const sntxTitles = sntxLang?.[testName];
      const llmTitles = llmLang?.[testName];

      for (const title of Object.keys(spacyTitles)) {
        compareSentences(
          spacyTitles[title],
          intlTitles[title],
          sntxTitles?.[title],
          llmTitles?.[title],
          `${LANG_NAMES[lang]} title: "${title}"`
        );
      }
    } else {
      compareSentences(
        spacyLang[testName],
        intlLang[testName],
        sntxLang?.[testName],
        llmLang?.[testName],
        `${LANG_NAMES[lang]} ${testName}`
      );
    }
  }
}

console.log(`\n${'='.repeat(75)}`);
console.log(`${BOLD}Summary${RESET}`);
console.log(`  Total test cases: ${totalTests}`);
console.log(`  ${GREEN}Agreements (all match): ${agreements}${RESET}`);
console.log(`  ${RED}Disagreements: ${disagreements}${RESET}`);
console.log(`  Agreement rate: ${((agreements / totalTests) * 100).toFixed(1)}%`);
