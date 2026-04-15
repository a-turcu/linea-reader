/**
 * Experiment: does removing "obvious" target-side words help content words
 * find better alignments?
 *
 * Hypothesis: argmax alignment lets a source word like `deur` lose to
 * high-similarity stopwords (`the`) even when a weaker content match
 * (`point`/`straight`) is the semantically correct pick. Strip the stopword
 * columns from the target and the argmax should reveal the hidden correct
 * match.
 *
 * Three variants per sentence:
 *   A. Full English target sentence
 *   B. Articles removed (the, a, an)
 *   C. Aggressive stopword list removed (articles + common preps + aux verbs)
 *
 * We approximate masking by removing the stopword tokens from the target side
 * before sending to the Hetzner SimAlign endpoint (can't hit the sim matrix
 * directly). The transformer context changes slightly, so this is "encode
 * without stopwords" not pure argmax masking — same shape of test though.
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
// Stopword lists
// ============================================================================

const ARTICLES = new Set(['the', 'a', 'an']);

const AGGRESSIVE = new Set([
  // articles
  'the', 'a', 'an',
  // prepositions
  'to', 'of', 'in', 'at', 'for', 'on', 'with', 'by', 'from', 'about', 'as',
  'into', 'over', 'under', 'through',
  // pronouns
  'he', 'she', 'it', 'they', 'we', 'i', 'you', 'him', 'her', 'them', 'us', 'me',
  'his', 'hers', 'its', 'their', 'our', 'my', 'your',
  // aux / copula
  'is', 'are', 'was', 'were', 'be', 'been', 'being', 'am',
  'have', 'has', 'had', 'do', 'does', 'did',
  'will', 'would', 'could', 'should', 'can', 'may', 'might', 'must',
  // conjunctions / misc
  'and', 'or', 'but', 'because', 'that', 'when', 'while', 'if', 'then',
  'so', 'than', 'not', 'no',
]);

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
// Test cases — reuse the idiom-grouping set; add one literal control case.
// ============================================================================

interface TestCase {
  carrier: string;
  label: string;
}

const TEST_CASES: TestCase[] = [
  {
    label: 'literal idiom (baseline mostly fine)',
    carrier: 'Toen Jan de koe bij de horens vatte werd alles duidelijk.',
  },
  {
    label: 'figurative idiom (baseline missed "straight" and "point")',
    carrier: 'Hij wilde meteen met de deur in huis vallen.',
  },
  {
    label: 'figurative idiom (baseline missed "swallow" and "bitter")',
    carrier: 'Hij moest door de zure appel heen bijten.',
  },
  {
    label: 'plain non-idiom sentence (control)',
    carrier: 'De man liep naar het grote bruine huis aan de rivier.',
  },
];

// ============================================================================

/** Build (target tokens, original index map) after masking stopwords. */
function maskTarget(
  tgtTokens: string[],
  stopwords: Set<string>,
): { masked: string[]; origIdx: number[] } {
  const masked: string[] = [];
  const origIdx: number[] = [];
  for (let i = 0; i < tgtTokens.length; i++) {
    if (!stopwords.has(tgtTokens[i].toLowerCase())) {
      masked.push(tgtTokens[i]);
      origIdx.push(i);
    }
  }
  return { masked, origIdx };
}

/** Map an alignment in masked-target coordinates back to original target coordinates. */
function remapAlignment(raw: RawAlignment, origIdx: number[]): RawAlignment {
  return {
    fwd: raw.fwd.map(([s, t]) => [s, origIdx[t]] as [number, number]),
    primary: raw.primary.map(([s, t]) => [s, origIdx[t]] as [number, number]),
    graded: raw.graded?.map(p => ({ ...p, tgt: origIdx[p.tgt] })),
  };
}

function srcMap(raw: RawAlignment, srcLen: number): Map<number, Set<number>> {
  const m = new Map<number, Set<number>>();
  for (let i = 0; i < srcLen; i++) m.set(i, new Set());
  for (const [s, t] of raw.primary) m.get(s)!.add(t);
  for (const [s, t] of raw.fwd) {
    if (m.get(s)!.size === 0) m.get(s)!.add(t);
  }
  return m;
}

function formatSrcMap(
  m: Map<number, Set<number>>,
  srcTokens: string[],
  tgtTokens: string[],
): string {
  const lines: string[] = [];
  for (let i = 0; i < srcTokens.length; i++) {
    const tgts = [...(m.get(i) ?? [])].sort((a, b) => a - b);
    const tgtsStr = tgts.length > 0
      ? tgts.map(t => `${t}:${tgtTokens[t]}`).join(' ')
      : '(—)';
    lines.push(`      ${i.toString().padStart(2)}:${srcTokens[i].padEnd(10)} → ${tgtsStr}`);
  }
  return lines.join('\n');
}

// ============================================================================

async function runCase(tc: TestCase) {
  console.log('\n' + '═'.repeat(80));
  console.log(`${tc.label}`);
  console.log(`Carrier: ${tc.carrier}`);

  const { translation } = await translateSentence(tc.carrier, 'nl');
  console.log(`Translation: ${translation}`);

  const srcTokens = tokenize(tc.carrier);
  const tgtTokens = tokenize(translation);

  // ---- Variant A: full English ----
  const rawA = await callAlign(tc.carrier, translation, srcTokens, tgtTokens);
  const mapA = srcMap(rawA, srcTokens.length);

  // ---- Variant B: articles removed ----
  const { masked: maskedB, origIdx: idxB } = maskTarget(tgtTokens, ARTICLES);
  const rawB_raw = await callAlign(tc.carrier, translation, srcTokens, maskedB);
  const rawB = remapAlignment(rawB_raw, idxB);
  const mapB = srcMap(rawB, srcTokens.length);

  // ---- Variant C: aggressive stopwords removed ----
  const { masked: maskedC, origIdx: idxC } = maskTarget(tgtTokens, AGGRESSIVE);
  const rawC_raw = await callAlign(tc.carrier, translation, srcTokens, maskedC);
  const rawC = remapAlignment(rawC_raw, idxC);
  const mapC = srcMap(rawC, srcTokens.length);

  console.log(`\n  Target (full):       ${tgtTokens.join(' ')}`);
  console.log(`  Target (no articles): ${maskedB.join(' ')}`);
  console.log(`  Target (aggressive):  ${maskedC.join(' ')}`);

  console.log('\n  [A] full English target:');
  console.log(formatSrcMap(mapA, srcTokens, tgtTokens));

  console.log('\n  [B] articles removed:');
  console.log(formatSrcMap(mapB, srcTokens, tgtTokens));

  console.log('\n  [C] aggressive stopwords removed:');
  console.log(formatSrcMap(mapC, srcTokens, tgtTokens));

  // ---- Change summary ----
  console.log('\n  Changes from A → B:');
  printChanges(mapA, mapB, srcTokens, tgtTokens);
  console.log('\n  Changes from A → C:');
  printChanges(mapA, mapC, srcTokens, tgtTokens);
}

function printChanges(
  before: Map<number, Set<number>>,
  after: Map<number, Set<number>>,
  srcTokens: string[],
  tgtTokens: string[],
) {
  let quiet = true;
  for (let i = 0; i < srcTokens.length; i++) {
    const b = [...(before.get(i) ?? [])].sort((a, b) => a - b).join(',');
    const a = [...(after.get(i) ?? [])].sort((x, y) => x - y).join(',');
    if (b === a) continue;
    quiet = false;
    const bStr = (before.get(i)?.size ?? 0) > 0
      ? [...before.get(i)!].sort((x, y) => x - y).map(t => tgtTokens[t]).join(' ')
      : '(—)';
    const aStr = (after.get(i)?.size ?? 0) > 0
      ? [...after.get(i)!].sort((x, y) => x - y).map(t => tgtTokens[t]).join(' ')
      : '(—)';
    console.log(`      ${srcTokens[i].padEnd(10)}: ${bStr}  →  ${aStr}`);
  }
  if (quiet) console.log('      (no changes)');
}

async function main() {
  console.log('='.repeat(80));
  console.log('Stopword masking experiment — does removing obvious target words help?');
  console.log('='.repeat(80));

  for (const tc of TEST_CASES) {
    try { await runCase(tc); }
    catch (err) { console.error(`"${tc.label}" failed:`, err); }
  }
  console.log('\n' + '='.repeat(80));
}

main().catch(err => { console.error(err); process.exit(1); });
