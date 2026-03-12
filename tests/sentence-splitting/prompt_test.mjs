/**
 * Test the combined split+translate prompt with pipe-delimited format.
 * Validates parsing reliability, quote handling, and sentence boundary quality.
 *
 * Usage:
 *   GROQ_API_KEY=... node prompt_test.mjs
 */

import { readFileSync, writeFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const testTexts = JSON.parse(readFileSync(join(__dirname, 'test-texts.json'), 'utf-8'));

const GROQ_API_KEY = process.env.GROQ_API_KEY;
if (!GROQ_API_KEY) {
  console.error('Set GROQ_API_KEY environment variable');
  process.exit(1);
}

const LANG_NAMES = { nl: 'Dutch', it: 'Italian', de: 'German', fr: 'French', es: 'Spanish' };

const SYSTEM_PROMPT = `You are a translator for language learning. Split the text into sentences and translate each.

Rules:
- Preserve source text exactly
- Translate naturally and idiomatically
- Keep dialogue with its attribution as one sentence
- Abbreviations (Dr., Prof., etc.) are not sentence boundaries
- Use straight quotes (' and ") in translations
- Translate faithfully including profanity and slang

Format:
1. [source] ||| [translation]
2. [source] ||| [translation]`;

const LINE_PATTERN = /^\d+\.\s*(.+?)\s*\|\|\|\s*(.+)$/;

function parseResponse(content) {
  const lines = content.split('\n').filter(l => l.trim());
  const parsed = [];
  const failures = [];

  for (const line of lines) {
    const match = line.match(LINE_PATTERN);
    if (match) {
      parsed.push({ source: match[1].trim(), translation: match[2].trim() });
    } else if (line.trim()) {
      failures.push(line);
    }
  }

  return { parsed, failures };
}

async function callGroq(text, lang) {
  const langName = LANG_NAMES[lang] || lang;

  const resp = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${GROQ_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'llama-3.3-70b-versatile',
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: `Translate this ${langName} to English:\n\n${text}` },
      ],
      temperature: 0.1,
      max_completion_tokens: 4096,
    }),
  });

  if (!resp.ok) {
    const err = await resp.text();
    throw new Error(`Groq API error ${resp.status}: ${err}`);
  }

  const data = await resp.json();
  return data.choices[0].message.content;
}

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// --- Main ---

const RESET = '\x1b[0m';
const GREEN = '\x1b[32m';
const RED = '\x1b[31m';
const YELLOW = '\x1b[33m';
const CYAN = '\x1b[36m';
const BOLD = '\x1b[1m';
const DIM = '\x1b[2m';
const MAGENTA = '\x1b[35m';

let totalCalls = 0;
let totalParsed = 0;
let totalFailedLines = 0;
let totalParseFailures = 0; // calls where we couldn't parse anything
const allResults = [];

async function testCase(text, lang, label) {
  if (totalCalls > 0) await delay(500);

  process.stderr.write(`  ${label}...`);
  try {
    const raw = await callGroq(text, lang);
    totalCalls++;

    const { parsed, failures } = parseResponse(raw);
    totalParsed += parsed.length;
    totalFailedLines += failures.length;

    const success = parsed.length > 0 && failures.length === 0;

    if (!success) {
      totalParseFailures++;
    }

    const result = { label, lang, success, parsed, failures, raw };
    allResults.push(result);

    if (success) {
      process.stderr.write(` ${GREEN}OK${RESET} (${parsed.length} sentences)\n`);
    } else {
      process.stderr.write(` ${RED}PARSE ISSUES${RESET} (${parsed.length} ok, ${failures.length} failed)\n`);
    }

    return result;
  } catch (e) {
    totalCalls++;
    process.stderr.write(` ${RED}ERROR: ${e.message}${RESET}\n`);
    allResults.push({ label, lang, success: false, error: e.message });
    return null;
  }
}

console.log(`${BOLD}Combined Split+Translate Prompt Test${RESET}`);
console.log(`${'='.repeat(60)}\n`);

for (const [lang, texts] of Object.entries(testTexts)) {
  console.log(`\n${BOLD}${CYAN}=== ${LANG_NAMES[lang]} (${lang}) ===${RESET}`);

  for (const [testName, text] of Object.entries(texts)) {
    if (testName === 'titles') {
      // Test a few titles individually
      for (const title of text.slice(0, 3)) {
        await testCase(title, lang, `title: "${title}"`);
      }
    } else {
      await testCase(text, lang, testName);
    }
  }
}

// --- Print detailed results ---

console.log(`\n${'='.repeat(60)}`);
console.log(`${BOLD}Detailed Results${RESET}\n`);

for (const r of allResults) {
  if (!r.success) {
    console.log(`${RED}ISSUE: ${r.label} (${r.lang})${RESET}`);
    if (r.error) {
      console.log(`  Error: ${r.error}`);
    } else {
      if (r.failures.length > 0) {
        console.log(`  Failed to parse:`);
        r.failures.forEach(f => console.log(`    ${RED}${f}${RESET}`));
      }
      console.log(`  Raw response:`);
      console.log(`  ${DIM}${r.raw}${RESET}`);
    }
    console.log();
  }
}

// --- Print all parsed output for inspection ---

console.log(`\n${BOLD}All Parsed Output${RESET}\n`);

for (const r of allResults) {
  if (r.parsed && r.parsed.length > 0) {
    console.log(`${YELLOW}${r.label} (${r.lang}):${RESET}`);
    for (const p of r.parsed) {
      console.log(`  ${DIM}src:${RESET} ${p.source}`);
      console.log(`  ${DIM}tgt:${RESET} ${p.translation}`);
      console.log();
    }
  }
}

// --- Summary ---

console.log(`${'='.repeat(60)}`);
console.log(`${BOLD}Summary${RESET}`);
console.log(`  API calls: ${totalCalls}`);
console.log(`  ${GREEN}Sentences parsed: ${totalParsed}${RESET}`);
console.log(`  ${totalFailedLines > 0 ? RED : GREEN}Unparseable lines: ${totalFailedLines}${RESET}`);
console.log(`  ${totalParseFailures > 0 ? RED : GREEN}Calls with parse issues: ${totalParseFailures}${RESET}`);
console.log(`  Parse success rate: ${((totalCalls - totalParseFailures) / totalCalls * 100).toFixed(1)}%`);

// Save raw results for analysis
writeFileSync(join(__dirname, 'prompt-test-results.json'), JSON.stringify(allResults, null, 2));
console.log(`\nFull results saved to prompt-test-results.json`);
