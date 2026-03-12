/**
 * Compare "natural" vs "learner-friendly" translation prompts.
 *
 * Phase 1: Split text into sentences (shared step)
 * Phase 2: Translate with both prompts using pre-split numbered sentences
 *
 * Usage: npx tsx experiments/llm-translation/compare.ts [lang]
 *   lang: dutch (default), italian, spanish, french, german
 *   Use "all" to run all languages.
 */

import { readFileSync } from 'fs';
import { resolve } from 'path';

// ── Load env ──
function loadEnv() {
  const paths = [
    '/home/alex/projects/reader/server/.env',
    resolve(process.cwd(), 'server/.env'),
  ];
  for (const p of paths) {
    try {
      const content = readFileSync(p, 'utf-8');
      for (const line of content.split('\n')) {
        const clean = line.replace(/\r$/, '');
        const match = clean.match(/^(\w+)=(.+)$/);
        if (match && !process.env[match[1]]) {
          process.env[match[1]] = match[2].trim().replace(/^["']|["']$/g, '');
        }
      }
      return;
    } catch { /* try next */ }
  }
}
loadEnv();

// ── Language config ──

const LANGUAGES: Record<string, { name: string; file: string }> = {
  dutch:   { name: 'Dutch',   file: 'dutch.txt' },
  italian: { name: 'Italian', file: 'italian.txt' },
  spanish: { name: 'Spanish', file: 'spanish.txt' },
  french:  { name: 'French',  file: 'french.txt' },
  german:  { name: 'German',  file: 'german.txt' },
};

// ── Translation prompts (translate-only, no sentence splitting) ──

const BASELINE_SYSTEM = `You are an expert translator. Given numbered sentences, provide a natural, fluent English translation for each.

Rules:
- Produce natural, idiomatic English
- Translate faithfully including profanity, slang, and mature language
- Use straight quotes (' and ") in translations
- Output MUST have same number of entries as input

Format:
1. [translation]
2. [translation]`;

const LEARNER_SYSTEM = `You are a translator helping language learners. The reader sees the original text alongside your translation, so make it easy for them to see how the two correspond.

Priorities (in order):
1. Accuracy — the meaning must be correct and complete
2. Structural closeness — mirror the source sentence structure where English allows it
3. Cognate preference — when two English words work equally well, pick the one closer to the source word (e.g. "restaurant" not "eatery", "reserve" not "book", "person" not "guy")
4. Natural English — the result should still read as correct, understandable English

Specific rules:
- Idioms and fixed expressions: translate to their English equivalent, NOT word-by-word (e.g. "in een stuip schieten" → "freak out", not "shoot into a convulsion")
- Word order: follow the source order when English grammar permits, but never produce ungrammatical English
- Use straight quotes (' and ") in translations
- Translate faithfully including profanity and slang
- Output MUST have same number of entries as input

Format:
1. [translation]
2. [translation]`;

// ── Sentence splitting prompt ──

const SPLIT_SYSTEM = `You are a sentence splitter for language learning. Split the text into sentences.

Rules:
- Keep dialogue with its attribution as one unit
- Abbreviations (Dr., Prof., etc.) are NOT sentence boundaries
- Preserve source text exactly

Format:
1. [sentence]
2. [sentence]`;

// ── API ──

async function callGroq(systemPrompt: string, userPrompt: string): Promise<string> {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) throw new Error('GROQ_API_KEY not found');

  const resp = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'llama-3.3-70b-versatile',
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      temperature: 0.1,
      max_completion_tokens: 8192,
    }),
  });

  if (!resp.ok) {
    const err = await resp.text();
    throw new Error(`Groq API error ${resp.status}: ${err}`);
  }

  const data = await resp.json();
  return data.choices?.[0]?.message?.content ?? '';
}

function parseNumberedLines(raw: string): string[] {
  const results: string[] = [];
  for (const line of raw.split('\n')) {
    const match = line.match(/^\d+\.\s*(.+)$/);
    if (match) {
      results.push(match[1].trim());
    }
  }
  return results;
}

// ── Display ──

function printComparison(sentences: string[], baseline: string[], learner: string[]) {
  for (let i = 0; i < sentences.length; i++) {
    const src = sentences[i];
    const bTrans = baseline[i] || '(missing)';
    const lTrans = learner[i] || '(missing)';
    const same = bTrans === lTrans;

    console.log(`\n${'─'.repeat(80)}`);
    console.log(`  SRC: ${src}`);
    console.log(`  NAT: ${bTrans}`);
    if (same) {
      console.log(`  LRN: (same)`);
    } else {
      console.log(`  LRN: ${lTrans}`);
    }
  }
}

// ── Run one language ──

async function runLanguage(langKey: string) {
  const lang = LANGUAGES[langKey];
  if (!lang) throw new Error(`Unknown language: ${langKey}`);

  const textPath = resolve(__dirname, 'data', lang.file);
  const text = readFileSync(textPath, 'utf-8').trim();

  console.log(`\n${'█'.repeat(80)}`);
  console.log(`  ${lang.name.toUpperCase()}`);
  console.log(`${'█'.repeat(80)}`);

  // Phase 1: Split into sentences
  console.log('Splitting into sentences...');
  const splitRaw = await callGroq(SPLIT_SYSTEM, `Split this ${lang.name} text into sentences:\n\n${text}`);
  const sentences = parseNumberedLines(splitRaw);
  console.log(`  → ${sentences.length} sentences`);

  // Build numbered input for translation
  const numberedInput = sentences.map((s, i) => `${i + 1}. ${s}`).join('\n');
  const translatePrompt = `Translate these ${lang.name} sentences to English:\n\n${numberedInput}`;

  // Phase 2: Translate with both prompts
  console.log('Translating with BASELINE prompt...');
  const baselineRaw = await callGroq(BASELINE_SYSTEM, translatePrompt);
  const baseline = parseNumberedLines(baselineRaw);

  console.log('Translating with LEARNER-FRIENDLY prompt...');
  const learnerRaw = await callGroq(LEARNER_SYSTEM, translatePrompt);
  const learner = parseNumberedLines(learnerRaw);

  // Report
  console.log(`\n${'═'.repeat(80)}`);
  console.log(`COMPARISON: NATURAL (NAT) vs LEARNER-FRIENDLY (LRN) — ${lang.name}`);
  console.log(`${'═'.repeat(80)}`);

  printComparison(sentences, baseline, learner);

  // Stats
  let different = 0;
  for (let i = 0; i < sentences.length; i++) {
    if (baseline[i] !== learner[i]) different++;
  }
  console.log(`\n${'═'.repeat(80)}`);
  console.log(`${lang.name}: ${sentences.length} sentences, ${different} differ (${Math.round(100 * different / sentences.length)}%)`);

  return { lang: lang.name, total: sentences.length, different };
}

// ── Main ──

async function main() {
  const arg = process.argv[2] || 'dutch';

  if (arg === 'all') {
    const results: { lang: string; total: number; different: number }[] = [];
    for (const key of Object.keys(LANGUAGES)) {
      results.push(await runLanguage(key));
    }
    console.log(`\n\n${'█'.repeat(80)}`);
    console.log('  SUMMARY');
    console.log(`${'█'.repeat(80)}`);
    for (const r of results) {
      console.log(`  ${r.lang.padEnd(10)} ${r.different}/${r.total} differ (${Math.round(100 * r.different / r.total)}%)`);
    }
  } else {
    await runLanguage(arg);
  }
}

main().catch(console.error);
