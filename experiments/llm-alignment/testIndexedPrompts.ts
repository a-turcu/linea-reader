/**
 * Compare two indexed-output prompt approaches for LLM alignment:
 *   A) "labeled" — tokens shown as idx:word, output as idx:word -> idx:word
 *   B) "indices-only" — tokens shown as idx:word, output as idx -> idx
 *
 * Run: npx tsx experiments/llm-alignment/testIndexedPrompts.ts
 */

import { readFileSync } from 'fs';
import { resolve } from 'path';

// Load .env.local manually
const envPath = resolve(__dirname, '../../webapp/.env.local');
for (const line of readFileSync(envPath, 'utf-8').split('\n')) {
  const match = line.match(/^(\w+)=(.*)$/);
  if (match) process.env[match[1]] = match[2];
}

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
const MODEL = 'openai/gpt-oss-120b';
const API_KEY = process.env.GROQ_API_KEY!;

// ── Test cases ──

interface TestCase {
  name: string;
  srcTokens: string[];
  tgtTokens: string[];
  sourceLang: string;
  /** Expected alignments as [srcIdx, tgtIdx][] */
  expected: [number, number][];
}

const TEST_CASES: TestCase[] = [
  {
    name: 'we/wij duplicate (combined sentence)',
    srcTokens: ['Kom', 'jongens', 'laten', 'we', 'alles', 'halen', 'wat', 'we', 'aan', 'eetbaars', 'in', 'huis', 'hebben', 'Dan', 'eten', 'wij', 'vandaag', 'maar', 'eens', 'niet'],
    tgtTokens: ["Come", "on", "boys", "let's", "get", "everything", "edible", "we", "have", "at", "home", "Then", "we", "won't", "eat", "today", "for", "once"],
    sourceLang: 'nl',
    expected: [
      // key alignments to check:
      [3, 3],   // first "we" (laten we) -> let's
      [7, 7],   // second "we" (wat we) -> we (have)
      [15, 12], // wij -> we (won't)
    ],
  },
  {
    name: 'we/wij duplicate (single sentence)',
    srcTokens: ['laten', 'we', 'alles', 'halen', 'wat', 'we', 'aan', 'eetbaars', 'in', 'huis', 'hebben'],
    tgtTokens: ["let's", "get", "everything", "edible", "we", "have", "at", "home"],
    sourceLang: 'nl',
    expected: [
      [1, 0],  // we (laten we) -> let's
      [5, 4],  // we (wat we) -> we
    ],
  },
  {
    name: 'het/het duplicate',
    srcTokens: ['Het', 'is', 'het', 'beste', 'boek', 'dat', 'ik', 'heb', 'gelezen'],
    tgtTokens: ['It', 'is', 'the', 'best', 'book', 'that', 'I', 'have', 'read'],
    sourceLang: 'nl',
    expected: [
      [0, 0],  // Het -> It
      [2, 2],  // het -> the
    ],
  },
  {
    name: 'simple no duplicates',
    srcTokens: ['Ik', 'eet', 'brood'],
    tgtTokens: ['I', 'eat', 'bread'],
    sourceLang: 'nl',
    expected: [
      [0, 0], [1, 1], [2, 2],
    ],
  },
];

// ── Prompt A: labeled (idx:word -> idx:word) ──

const SYSTEM_A = `You are a word alignment tool for language learning. Given numbered source and target tokens, align each source word to its best target match.

Format:
- One source word per line: idx:source_word -> idx:target_word
- For multiple targets: idx:source_word -> idx:target1, idx:target2
- NEVER combine multiple source words on the left of ->
- If two source words map to the same target, write two separate lines
- Skip words with no semantic match
- The idx: prefix MUST match the token's position number from the input

Patterns to handle:
- Separable verbs (Dutch/German): each part -> the target verb, on separate lines
- Compound words: one source word -> all target equivalents with commas
- Compound tenses: align auxiliary and participle to their respective targets
- Clitics/reflexives: each clitic -> what it semantically represents
- Idioms: align the closest word pairs, skip unmappable words

Example — separable verb:
Source (nl): 0:Ik 1:bel 2:je 3:morgen 4:op
Target (en): 0:I 1:will 2:call 3:you 4:tomorrow

0:Ik -> 0:I
1:bel -> 2:call
2:je -> 3:you
3:morgen -> 4:tomorrow
4:op -> 2:call

Example — compound word:
Source (nl): 0:De 1:fietsenstalling 2:was 3:vol
Target (en): 0:The 1:bicycle 2:parking 3:area 4:was 5:full

0:De -> 0:The
1:fietsenstalling -> 1:bicycle, 2:parking, 3:area
2:was -> 4:was
3:vol -> 5:full`;

function buildPromptA(srcTokens: string[], tgtTokens: string[], sourceLang: string): string {
  const src = srcTokens.map((t, i) => `${i}:${t}`).join(' ');
  const tgt = tgtTokens.map((t, i) => `${i}:${t}`).join(' ');
  return `Align these words:\nSource (${sourceLang}): ${src}\nTarget (en): ${tgt}`;
}

function parseResponseA(raw: string, srcTokens: string[], tgtTokens: string[]): [number, number][] {
  const pairs: [number, number][] = [];
  for (const line of raw.split('\n')) {
    const match = line.match(/^(\d+):\S+\s*->\s*(.+)$/);
    if (!match) continue;
    const srcIdx = parseInt(match[1], 10);
    const targets = match[2].split(',').map(t => t.trim());
    for (const tgt of targets) {
      const tgtMatch = tgt.match(/^(\d+):/);
      if (tgtMatch) {
        const tgtIdx = parseInt(tgtMatch[1], 10);
        if (srcIdx < srcTokens.length && tgtIdx < tgtTokens.length) {
          pairs.push([srcIdx, tgtIdx]);
        }
      }
    }
  }
  return pairs;
}

// ── Prompt B: indices only (idx -> idx) ──

const SYSTEM_B = `You are a word alignment tool for language learning. Given numbered source and target tokens, output the alignment as index pairs.

Format:
- One alignment per line: src_index -> tgt_index
- For multiple targets: src_index -> tgt_index, tgt_index
- If two source words map to the same target, write two separate lines
- Skip words with no semantic match
- Use ONLY the numbers from the input

Patterns to handle:
- Separable verbs (Dutch/German): each part -> the target verb index, on separate lines
- Compound words: one source index -> all target indices with commas
- Compound tenses: align auxiliary and participle to their respective targets
- Clitics/reflexives: each clitic -> what it semantically represents
- Idioms: align the closest word pairs, skip unmappable words

Example — separable verb:
Source (nl): 0:Ik 1:bel 2:je 3:morgen 4:op
Target (en): 0:I 1:will 2:call 3:you 4:tomorrow

0 -> 0
1 -> 2
2 -> 3
3 -> 4
4 -> 2

Example — compound word:
Source (nl): 0:De 1:fietsenstalling 2:was 3:vol
Target (en): 0:The 1:bicycle 2:parking 3:area 4:was 5:full

0 -> 0
1 -> 1, 2, 3
2 -> 4
3 -> 5`;

function buildPromptB(srcTokens: string[], tgtTokens: string[], sourceLang: string): string {
  const src = srcTokens.map((t, i) => `${i}:${t}`).join(' ');
  const tgt = tgtTokens.map((t, i) => `${i}:${t}`).join(' ');
  return `Align these words:\nSource (${sourceLang}): ${src}\nTarget (en): ${tgt}`;
}

function parseResponseB(raw: string, srcTokens: string[], tgtTokens: string[]): [number, number][] {
  const pairs: [number, number][] = [];
  for (const line of raw.split('\n')) {
    const match = line.match(/^(\d+)\s*->\s*(.+)$/);
    if (!match) continue;
    const srcIdx = parseInt(match[1], 10);
    const targets = match[2].split(',').map(t => t.trim());
    for (const tgt of targets) {
      const tgtIdx = parseInt(tgt, 10);
      if (!isNaN(tgtIdx) && srcIdx < srcTokens.length && tgtIdx < tgtTokens.length) {
        pairs.push([srcIdx, tgtIdx]);
      }
    }
  }
  return pairs;
}

// ── API call ──

async function callGroq(systemPrompt: string, userPrompt: string): Promise<{ content: string; usage: { prompt_tokens: number; completion_tokens: number; total_tokens: number } }> {
  const resp = await fetch(GROQ_URL, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: MODEL,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      temperature: 0.0,
      max_completion_tokens: 4096,
      reasoning_effort: 'low',
    }),
  });

  if (!resp.ok) {
    const err = await resp.text();
    throw new Error(`Groq ${resp.status}: ${err.slice(0, 300)}`);
  }

  const data = await resp.json();
  return {
    content: data.choices?.[0]?.message?.content ?? '',
    usage: data.usage ?? { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
  };
}

// ── Scoring ──

function scoreAlignment(actual: [number, number][], expected: [number, number][]): { hits: number; misses: number; details: string[] } {
  const actualSet = new Set(actual.map(([s, t]) => `${s}-${t}`));
  const details: string[] = [];
  let hits = 0;
  let misses = 0;

  for (const [s, t] of expected) {
    const key = `${s}-${t}`;
    if (actualSet.has(key)) {
      hits++;
      details.push(`  ✓ ${s} -> ${t}`);
    } else {
      misses++;
      details.push(`  ✗ ${s} -> ${t} (MISSING)`);
    }
  }
  return { hits, misses, details };
}

// ── Main ──

async function main() {
  if (!API_KEY) {
    console.error('GROQ_API_KEY not set');
    process.exit(1);
  }

  console.log('=== Comparing indexed prompt approaches ===\n');
  console.log(`Model: ${MODEL}\n`);

  const totals = { A: { hits: 0, misses: 0, promptTok: 0, completionTok: 0 }, B: { hits: 0, misses: 0, promptTok: 0, completionTok: 0 } };

  for (const tc of TEST_CASES) {
    console.log(`\n--- ${tc.name} ---`);
    console.log(`Source: ${tc.srcTokens.join(' ')}`);
    console.log(`Target: ${tc.tgtTokens.join(' ')}`);

    // Approach A
    const promptA = buildPromptA(tc.srcTokens, tc.tgtTokens, tc.sourceLang);
    let resultA: { content: string; usage: { prompt_tokens: number; completion_tokens: number } };
    try {
      resultA = await callGroq(SYSTEM_A, promptA);
    } catch (e: any) {
      console.log(`\n[A] labeled — ERROR: ${e.message}`);
      continue;
    }
    const pairsA = parseResponseA(resultA.content, tc.srcTokens, tc.tgtTokens);
    const scoreA = scoreAlignment(pairsA, tc.expected);
    totals.A.hits += scoreA.hits;
    totals.A.misses += scoreA.misses;
    totals.A.promptTok += resultA.usage.prompt_tokens;
    totals.A.completionTok += resultA.usage.completion_tokens;

    console.log(`\n[A] labeled (idx:word -> idx:word)`);
    console.log(`  Tokens: ${resultA.usage.prompt_tokens} prompt + ${resultA.usage.completion_tokens} completion`);
    console.log(`  Raw response:\n${resultA.content.split('\n').map(l => '    ' + l).join('\n')}`);
    console.log(`  Key alignments: ${scoreA.hits}/${tc.expected.length}`);
    for (const d of scoreA.details) console.log(d);

    // Brief pause to avoid rate limit
    await new Promise(r => setTimeout(r, 1000));

    // Approach B
    const promptB = buildPromptB(tc.srcTokens, tc.tgtTokens, tc.sourceLang);
    let resultB: { content: string; usage: { prompt_tokens: number; completion_tokens: number } };
    try {
      resultB = await callGroq(SYSTEM_B, promptB);
    } catch (e: any) {
      console.log(`\n[B] indices-only — ERROR: ${e.message}`);
      continue;
    }
    const pairsB = parseResponseB(resultB.content, tc.srcTokens, tc.tgtTokens);
    const scoreB = scoreAlignment(pairsB, tc.expected);
    totals.B.hits += scoreB.hits;
    totals.B.misses += scoreB.misses;
    totals.B.promptTok += resultB.usage.prompt_tokens;
    totals.B.completionTok += resultB.usage.completion_tokens;

    console.log(`\n[B] indices-only (idx -> idx)`);
    console.log(`  Tokens: ${resultB.usage.prompt_tokens} prompt + ${resultB.usage.completion_tokens} completion`);
    console.log(`  Raw response:\n${resultB.content.split('\n').map(l => '    ' + l).join('\n')}`);
    console.log(`  Key alignments: ${scoreB.hits}/${tc.expected.length}`);
    for (const d of scoreB.details) console.log(d);

    await new Promise(r => setTimeout(r, 1000));
  }

  // Summary
  console.log('\n\n=== SUMMARY ===');
  console.log(`[A] labeled:      ${totals.A.hits}/${totals.A.hits + totals.A.misses} key alignments correct | ${totals.A.promptTok} prompt + ${totals.A.completionTok} completion tokens`);
  console.log(`[B] indices-only: ${totals.B.hits}/${totals.B.hits + totals.B.misses} key alignments correct | ${totals.B.promptTok} prompt + ${totals.B.completionTok} completion tokens`);
}

main().catch(console.error);
