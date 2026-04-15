/**
 * Experiment: option 1 from previous analysis — encode the idiom as its own
 * input to LaBSE (no carrier sentence), and see if it aligns to different /
 * better target words than the carrier-contextualized version.
 *
 * Three variants per idiom:
 *   A. Full carrier sentence, idiom merged into one src token (previous test)
 *   B. Idiom ALONE as source "sentence" (1 token), vs full English sentence
 *   C. Idiom alone (1 token) vs expected English idiom alone (1 token)
 *
 * Expectation: B may produce a different vector because contextualization
 * comes from the idiom itself, not from the surrounding words. C is a direct
 * phrase-vs-phrase similarity for calibration.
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
// Test cases — reused from test-idiom-grouping.ts, focused subset
// ============================================================================

interface TestCase {
  carrier: string;        // full Dutch sentence
  idiomPhrase: string;    // just the Dutch idiom as a standalone phrase
  idiomTokens: string[];  // surface-form tokens for span location in carrier
  idiomName: string;
  englishIdiom: string;   // canonical English equivalent (for variant C)
}

const TEST_CASES: TestCase[] = [
  {
    carrier: 'Toen Jan de koe bij de horens vatte werd alles duidelijk.',
    idiomPhrase: 'de koe bij de horens vatten',
    idiomTokens: ['de', 'koe', 'bij', 'de', 'horens', 'vatte'],
    idiomName: 'de koe bij de horens vatten',
    englishIdiom: 'took the bull by the horns',
  },
  {
    carrier: 'Hij wilde meteen met de deur in huis vallen.',
    idiomPhrase: 'met de deur in huis vallen',
    idiomTokens: ['met', 'de', 'deur', 'in', 'huis', 'vallen'],
    idiomName: 'met de deur in huis vallen',
    englishIdiom: 'get straight to the point',
  },
  {
    carrier: 'Hij moest door de zure appel heen bijten.',
    idiomPhrase: 'door de zure appel heen bijten',
    idiomTokens: ['door', 'de', 'zure', 'appel', 'heen', 'bijten'],
    idiomName: 'door de zure appel heen bijten',
    englishIdiom: 'swallow the bitter pill',
  },
];

// ============================================================================

function findSpan(srcTokens: string[], idiomTokens: string[]): [number, number] | null {
  outer: for (let i = 0; i + idiomTokens.length <= srcTokens.length; i++) {
    for (let j = 0; j < idiomTokens.length; j++) {
      if (srcTokens[i + j].toLowerCase() !== idiomTokens[j].toLowerCase()) continue outer;
    }
    return [i, i + idiomTokens.length - 1];
  }
  return null;
}

function mergeSpan(tokens: string[], start: number, end: number) {
  return [
    ...tokens.slice(0, start),
    tokens.slice(start, end + 1).join(' '),
    ...tokens.slice(end + 1),
  ];
}

function formatScores(
  raw: RawAlignment,
  srcIdx: number,
  tgtTokens: string[],
): { str: string; pairs: { tgt: number; score: number }[] } {
  const pairs = (raw.graded ?? [])
    .filter(p => p.src === srcIdx)
    .sort((a, b) => b.score - a.score);
  const str = pairs
    .map(p => `${p.tgt}:${tgtTokens[p.tgt]}=${p.score.toFixed(2)}`)
    .join(' ');
  return { str, pairs };
}

function avgScore(pairs: { score: number }[]): number {
  if (pairs.length === 0) return 0;
  return pairs.reduce((s, p) => s + p.score, 0) / pairs.length;
}

// ============================================================================

async function runCase(tc: TestCase) {
  console.log('\n' + '═'.repeat(80));
  console.log(`Idiom: ${tc.idiomName}`);

  // Get one shared English translation for variants A and B
  const { translation } = await translateSentence(tc.carrier, 'nl');
  console.log(`Carrier: ${tc.carrier}`);
  console.log(`Translation: ${translation}`);

  const carrierSrc = tokenize(tc.carrier);
  const carrierTgt = tokenize(translation);
  const span = findSpan(carrierSrc, tc.idiomTokens);
  if (!span) {
    console.log('  ✗ span not found — skipping');
    return;
  }

  // ---------- Variant A: full carrier, idiom merged ----------
  const mergedSrc = mergeSpan(carrierSrc, span[0], span[1]);
  const mergedIdx = span[0];
  const rawA = await callAlign(tc.carrier, translation, mergedSrc, carrierTgt);
  const scoresA = formatScores(rawA, mergedIdx, carrierTgt);

  console.log(`\n  [A] Full carrier, idiom merged:`);
  console.log(`      src[${mergedIdx}] = "${mergedSrc[mergedIdx]}"`);
  console.log(`      vs tgt: ${carrierTgt.join(' ')}`);
  console.log(`      → ${scoresA.str || '(none)'}`);
  console.log(`      avg score: ${avgScore(scoresA.pairs).toFixed(3)}`);

  // ---------- Variant B: idiom alone, vs full English sentence ----------
  // Source sentence = just the idiom (1 token). Target = full English sentence.
  const rawB = await callAlign(
    tc.idiomPhrase,       // source sentence text (server uses this for logs)
    translation,          // same target sentence
    [tc.idiomPhrase],     // ONE merged token, no carrier
    carrierTgt,           // same English tokens
  );
  const scoresB = formatScores(rawB, 0, carrierTgt);

  console.log(`\n  [B] Idiom alone (no carrier) vs full English sentence:`);
  console.log(`      src[0] = "${tc.idiomPhrase}"`);
  console.log(`      vs tgt: ${carrierTgt.join(' ')}`);
  console.log(`      → ${scoresB.str || '(none)'}`);
  console.log(`      avg score: ${avgScore(scoresB.pairs).toFixed(3)}`);

  // ---------- Variant C: idiom alone vs English idiom alone ----------
  // Both sides are single merged tokens → 1x1 similarity measurement.
  const englishTgtTokens = tokenize(tc.englishIdiom);
  const rawC = await callAlign(
    tc.idiomPhrase,
    tc.englishIdiom,
    [tc.idiomPhrase],
    [tc.englishIdiom],  // merge English idiom into one token too
  );
  const scoresC = formatScores(rawC, 0, [tc.englishIdiom]);

  console.log(`\n  [C] Idiom alone vs English idiom alone (phrase ↔ phrase):`);
  console.log(`      src[0] = "${tc.idiomPhrase}"`);
  console.log(`      tgt[0] = "${tc.englishIdiom}"`);
  console.log(`      → ${scoresC.str || '(none)'}`);

  // ---------- Variant D: idiom alone (per-word src) vs English idiom alone (per-word tgt) ----------
  const idiomSrcWords = tokenize(tc.idiomPhrase);
  const rawD = await callAlign(
    tc.idiomPhrase,
    tc.englishIdiom,
    idiomSrcWords,
    englishTgtTokens,
  );
  console.log(`\n  [D] Per-word alignment inside the isolated idiom pair:`);
  console.log(`      src: ${idiomSrcWords.map((t, i) => `${i}:${t}`).join(' ')}`);
  console.log(`      tgt: ${englishTgtTokens.map((t, i) => `${i}:${t}`).join(' ')}`);
  const dAlignedSrcs = new Set((rawD.primary ?? []).map(p => p[0]));
  const dUnaligned = idiomSrcWords.map((t, i) => (dAlignedSrcs.has(i) ? null : `${i}:${t}`)).filter(Boolean);
  console.log(`      pairs: ${(rawD.primary ?? []).map(([s, t]) => `${idiomSrcWords[s]}→${englishTgtTokens[t]}`).join('  ')}`);
  if (dUnaligned.length > 0) console.log(`      unaligned src: ${dUnaligned.join(' ')}`);

  // ---------- Compare A vs B targets ----------
  const tgtsA = new Set(scoresA.pairs.map(p => p.tgt));
  const tgtsB = new Set(scoresB.pairs.map(p => p.tgt));
  const onlyInA = [...tgtsA].filter(t => !tgtsB.has(t));
  const onlyInB = [...tgtsB].filter(t => !tgtsA.has(t));
  const sameTargets = onlyInA.length === 0 && onlyInB.length === 0;
  console.log(`\n  [A vs B] ${sameTargets ? 'SAME target set' : 'DIFFERENT target sets'}`);
  if (onlyInA.length > 0) console.log(`    only in A: ${onlyInA.map(t => `${t}:${carrierTgt[t]}`).join(' ')}`);
  if (onlyInB.length > 0) console.log(`    only in B: ${onlyInB.map(t => `${t}:${carrierTgt[t]}`).join(' ')}`);
}

async function main() {
  console.log('='.repeat(80));
  console.log('Phrase-encoding experiment — does isolated encoding change alignment?');
  console.log('='.repeat(80));

  for (const tc of TEST_CASES) {
    try { await runCase(tc); }
    catch (err) { console.error(`"${tc.idiomName}" failed:`, err); }
  }
  console.log('\n' + '='.repeat(80));
}

main().catch(err => { console.error(err); process.exit(1); });
