/**
 * Experiment: does pre-grouping idiom source tokens into one multi-word
 * "token" improve SimAlign's behaviour?
 *
 * For each idiom:
 *   1. Build a short Dutch carrier sentence where the idiom is contiguous
 *   2. Translate via Groq (production prompt)
 *   3. Align twice via Hetzner SimAlign:
 *        - baseline: regular per-word src_tokens
 *        - grouped:  idiom merged into ONE multi-word src_token
 *   4. Report which target words the merged idiom token attracts
 *
 * Run: cd experiments/expression-detection && npx tsx test-idiom-grouping.ts
 */

import { readFileSync } from 'fs';
import { translateSentence } from './translate';
import { tokenize } from './tokenizer';

function loadWebappEnv() {
  const path = '/home/alex/projects/reader/.worktrees/defaults/webapp/.env.local';
  try {
    const content = readFileSync(path, 'utf-8');
    for (const line of content.split('\n')) {
      const clean = line.replace(/\r$/, '').trim();
      if (!clean || clean.startsWith('#')) continue;
      const m = clean.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/);
      if (m && !process.env[m[1]]) {
        process.env[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
      }
    }
  } catch { /* fine */ }
}
loadWebappEnv();

const HETZNER_URL = 'https://align.readlinea.com';

// ============================================================================
// Test cases: each carrier sentence has one idiom in a contiguous token span.
// `idiomTokens` is the surface-form sequence (used to locate the span).
// `expectedEnglish` is the English idiom we hope the merged token attracts.
// ============================================================================

interface TestCase {
  sentence: string;
  idiomTokens: string[];
  idiomName: string;
  expectedEnglish: string[];
}

const TEST_CASES: TestCase[] = [
  {
    sentence: 'Toen Jan de koe bij de horens vatte werd alles duidelijk.',
    idiomTokens: ['de', 'koe', 'bij', 'de', 'horens', 'vatte'],
    idiomName: 'de koe bij de horens vatten',
    expectedEnglish: ['took', 'the', 'bull', 'by', 'the', 'horns'],
  },
  {
    sentence: 'Hij wilde meteen met de deur in huis vallen.',
    idiomTokens: ['met', 'de', 'deur', 'in', 'huis', 'vallen'],
    idiomName: 'met de deur in huis vallen',
    expectedEnglish: ['get', 'straight', 'to', 'the', 'point'],
  },
  {
    sentence: 'Met dat antwoord wist hij de spijker op de kop te slaan.',
    idiomTokens: ['de', 'spijker', 'op', 'de', 'kop', 'te', 'slaan'],
    idiomName: 'de spijker op de kop slaan',
    expectedEnglish: ['hit', 'the', 'nail', 'on', 'the', 'head'],
  },
  {
    sentence: 'Zijn baas probeerde hem iets op de mouw te spelden.',
    idiomTokens: ['iets', 'op', 'de', 'mouw', 'te', 'spelden'],
    idiomName: 'iets op de mouw spelden',
    expectedEnglish: ['pull', 'the', 'wool', 'over', 'his', 'eyes'],
  },
  {
    sentence: 'Hij moest door de zure appel heen bijten.',
    idiomTokens: ['door', 'de', 'zure', 'appel', 'heen', 'bijten'],
    idiomName: 'door de zure appel heen bijten',
    expectedEnglish: ['swallow', 'the', 'bitter', 'pill'],
  },
  {
    sentence: 'Eindelijk besloot hij schoon schip te maken.',
    idiomTokens: ['schoon', 'schip', 'te', 'maken'],
    idiomName: 'schoon schip maken',
    expectedEnglish: ['come', 'clean'],
  },
];

// ============================================================================
// Hetzner SimAlign call
// ============================================================================

interface RawAlignment {
  fwd: [number, number][];
  primary: [number, number][];
  graded?: { src: number; tgt: number; score: number; gap: number; confident: boolean }[];
}

async function callAlign(
  original: string,
  translation: string,
  srcTokens: string[],
  tgtTokens: string[],
): Promise<RawAlignment> {
  const resp = await fetch(`${HETZNER_URL}/align-sentences`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sentences: [{ original, translation, src_tokens: srcTokens, tgt_tokens: tgtTokens }],
      source_lang: 'nl',
      target_lang: 'en',
    }),
  });
  if (!resp.ok) throw new Error(`Hetzner ${resp.status}: ${await resp.text()}`);
  const data = (await resp.json()) as { alignments: { alignments: RawAlignment }[] };
  return data.alignments[0].alignments;
}

// ============================================================================
// Helpers
// ============================================================================

/** Find the contiguous span of `idiomTokens` inside `srcTokens` (case-insensitive). */
function findSpan(srcTokens: string[], idiomTokens: string[]): [number, number] | null {
  outer: for (let i = 0; i + idiomTokens.length <= srcTokens.length; i++) {
    for (let j = 0; j < idiomTokens.length; j++) {
      if (srcTokens[i + j].toLowerCase() !== idiomTokens[j].toLowerCase()) continue outer;
    }
    return [i, i + idiomTokens.length - 1];
  }
  return null;
}

/** Build a new token list where indices [start..end] are joined into one token. */
function mergeSpan(tokens: string[], start: number, end: number): { merged: string[]; mergedIdx: number } {
  const merged = [
    ...tokens.slice(0, start),
    tokens.slice(start, end + 1).join(' '),
    ...tokens.slice(end + 1),
  ];
  return { merged, mergedIdx: start };
}

/** Build src→targets map from a RawAlignment, preferring `primary` then `fwd`. */
function srcToTargets(raw: RawAlignment, srcLen: number): Map<number, Set<number>> {
  const map = new Map<number, Set<number>>();
  for (const [s, t] of raw.primary) {
    if (!map.has(s)) map.set(s, new Set());
    map.get(s)!.add(t);
  }
  for (const [s, t] of raw.fwd) {
    if (!map.has(s)) map.set(s, new Set([t]));
  }
  for (let i = 0; i < srcLen; i++) if (!map.has(i)) map.set(i, new Set());
  return map;
}

/** Average graded score for a (src, tgt) set, if available. */
function gradedScores(raw: RawAlignment, src: number): Array<{ tgt: number; score: number }> {
  if (!raw.graded) return [];
  return raw.graded
    .filter(p => p.src === src)
    .map(p => ({ tgt: p.tgt, score: p.score }));
}

// ============================================================================
// Main
// ============================================================================

async function runCase(tc: TestCase) {
  console.log('\n' + '═'.repeat(80));
  console.log(`Idiom: ${tc.idiomName}`);
  console.log(`Carrier: ${tc.sentence}`);

  const { translation } = await translateSentence(tc.sentence, 'nl');
  console.log(`Translation: ${translation}`);

  const srcTokens = tokenize(tc.sentence);
  const tgtTokens = tokenize(translation);

  const span = findSpan(srcTokens, tc.idiomTokens);
  if (!span) {
    console.log(`  ✗ idiom span not contiguous in tokenized source — skipping`);
    return;
  }
  console.log(
    `Source tokens: ${srcTokens.map((t, i) => `${i}:${t}`).join(' ')}`,
  );
  console.log(
    `Target tokens: ${tgtTokens.map((t, i) => `${i}:${t}`).join(' ')}`,
  );
  console.log(`Idiom span: src ${span[0]}..${span[1]}  →  expected English: ${tc.expectedEnglish.join(' ')}`);

  // -------- Baseline: per-word alignment --------
  const baseline = await callAlign(tc.sentence, translation, srcTokens, tgtTokens);
  const baseMap = srcToTargets(baseline, srcTokens.length);

  console.log(`\n  [BASELINE — per word]`);
  for (let i = span[0]; i <= span[1]; i++) {
    const tgts = [...(baseMap.get(i) ?? [])].sort((a, b) => a - b);
    const tgtsStr = tgts.length > 0 ? tgts.map(t => `${t}:${tgtTokens[t]}`).join(' ') : '(unaligned)';
    console.log(`    ${i}:${srcTokens[i]}  →  ${tgtsStr}`);
  }
  // What targets did the whole idiom attract collectively?
  const baseTgts = new Set<number>();
  for (let i = span[0]; i <= span[1]; i++) {
    for (const t of baseMap.get(i) ?? []) baseTgts.add(t);
  }
  console.log(
    `    UNION: ${[...baseTgts].sort((a, b) => a - b).map(t => `${t}:${tgtTokens[t]}`).join(' ') || '(none)'}`,
  );

  // -------- Grouped: merged idiom token --------
  const { merged, mergedIdx } = mergeSpan(srcTokens, span[0], span[1]);
  const grouped = await callAlign(tc.sentence, translation, merged, tgtTokens);
  const groupMap = srcToTargets(grouped, merged.length);
  const idiomTgts = [...(groupMap.get(mergedIdx) ?? [])].sort((a, b) => a - b);
  const gradedForIdiom = gradedScores(grouped, mergedIdx);

  console.log(`\n  [GROUPED — idiom merged into one src token]`);
  console.log(`    merged token (idx ${mergedIdx}): "${merged[mergedIdx]}"`);
  console.log(
    `    aligned to: ${idiomTgts.length > 0 ? idiomTgts.map(t => `${t}:${tgtTokens[t]}`).join(' ') : '(none)'}`,
  );
  if (gradedForIdiom.length > 0) {
    console.log(
      `    scores: ${gradedForIdiom.map(p => `${p.tgt}:${tgtTokens[p.tgt]}=${p.score.toFixed(2)}`).join(' ')}`,
    );
  }

  // -------- Coverage of expected English idiom --------
  const expectedSet = new Set(tc.expectedEnglish.map(t => t.toLowerCase()));
  const baseHits = [...baseTgts].filter(t => expectedSet.has(tgtTokens[t].toLowerCase())).length;
  const groupedHits = idiomTgts.filter(t => expectedSet.has(tgtTokens[t].toLowerCase())).length;
  console.log(
    `\n  Coverage of expected English idiom (${tc.expectedEnglish.length} words):` +
    `\n    baseline:  ${baseHits}/${tc.expectedEnglish.length}` +
    `\n    grouped:   ${groupedHits}/${tc.expectedEnglish.length}`,
  );
}

async function main() {
  console.log('='.repeat(80));
  console.log('Idiom grouping experiment — does pre-merging idiom tokens help?');
  console.log('='.repeat(80));

  for (const tc of TEST_CASES) {
    try {
      await runCase(tc);
    } catch (err) {
      console.error(`Case "${tc.idiomName}" failed:`, err);
    }
  }

  console.log('\n' + '='.repeat(80));
}

main().catch(err => {
  console.error('Experiment failed:', err);
  process.exit(1);
});
