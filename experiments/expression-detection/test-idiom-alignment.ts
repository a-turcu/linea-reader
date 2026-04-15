/**
 * Experiment: how well does the current pipeline (translation + SimAlign,
 * idiom detection DISABLED) handle a sentence packed with Dutch idioms?
 *
 * Pipeline:
 *   1. Translate via Groq (production prompt)
 *   2. Tokenize source + target
 *   3. Call Hetzner SimAlign server directly (skip idiom detection)
 *   4. Run the same union-find grouping the webapp uses
 *   5. Print groups annotated with the idioms we expect to see
 *
 * Run: cd experiments/expression-detection && npx tsx test-idiom-alignment.ts
 */

import { readFileSync } from 'fs';
import { translateSentence } from './translate';
import { tokenize } from './tokenizer';

// Load HETZNER_SERVER_URL from webapp/.env.local
function loadWebappEnv() {
  const path = '/home/alex/projects/reader/.worktrees/defaults/webapp/.env.local';
  try {
    const content = readFileSync(path, 'utf-8');
    for (const line of content.split('\n')) {
      const clean = line.replace(/\r$/, '').trim();
      if (!clean || clean.startsWith('#')) continue;
      const match = clean.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/);
      if (match && !process.env[match[1]]) {
        process.env[match[1]] = match[2].trim().replace(/^["']|["']$/g, '');
      }
    }
  } catch (err) {
    console.warn('Could not load webapp/.env.local:', err);
  }
}
loadWebappEnv();

// ============================================================================
// Test sentence — long Dutch sentence with 6 well-known idioms
// ============================================================================

const TEST_SENTENCE =
  'Toen Jan met de deur in huis viel en de koe bij de horens vatte, sloeg hij meteen de spijker op de kop, want hij wist dat zijn baas hem al maanden iets op de mouw probeerde te spelden en dat hij niet langer door de zure appel hoefde te bijten als hij eindelijk schoon schip zou maken.';

// Idioms we expect to be present. `tokens` is the exact surface-form sequence
// in TEST_SENTENCE (with conjugations, no extra fillers), in source order.
const EXPECTED_IDIOMS: {
  dutch: string;
  english: string;
  literal: string;
  tokens: string[];
}[] = [
  {
    dutch: 'met de deur in huis vallen',
    english: 'get straight to the point',
    literal: 'fall with the door into the house',
    tokens: ['met', 'de', 'deur', 'in', 'huis', 'viel'],
  },
  {
    dutch: 'de koe bij de horens vatten',
    english: 'take the bull by the horns',
    literal: 'grab the cow by the horns',
    tokens: ['de', 'koe', 'bij', 'de', 'horens', 'vatte'],
  },
  {
    dutch: 'de spijker op de kop slaan',
    english: 'hit the nail on the head',
    literal: 'strike the nail on the head',
    tokens: ['sloeg', 'de', 'spijker', 'op', 'de', 'kop'],
  },
  {
    dutch: 'iets op de mouw spelden',
    english: 'pull the wool over someone\'s eyes',
    literal: 'pin something on the sleeve',
    tokens: ['iets', 'op', 'de', 'mouw', 'spelden'],
  },
  {
    dutch: 'door de zure appel heen bijten',
    english: 'swallow the bitter pill / bite the bullet',
    literal: 'bite through the sour apple',
    tokens: ['door', 'de', 'zure', 'appel', 'bijten'],
  },
  {
    dutch: 'schoon schip maken',
    english: 'come clean / settle things',
    literal: 'make a clean ship',
    tokens: ['schoon', 'schip', 'maken'],
  },
];

// ============================================================================
// SimAlign call (Hetzner server, same call shape as the webapp)
// ============================================================================

interface RawAlignment {
  fwd: [number, number][];
  primary: [number, number][];
  graded?: { src: number; tgt: number; score: number; gap: number; confident: boolean }[];
}

async function callHetznerAlign(
  original: string,
  translation: string,
  srcTokens: string[],
  tgtTokens: string[],
): Promise<RawAlignment> {
  // The Hetzner box's Caddy serves only on this hostname (the env var holds
  // the bare IP, which redirects to https + fails the cert SNI check).
  const url = 'https://align.readlinea.com';

  const resp = await fetch(`${url}/align-sentences`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sentences: [
        {
          original,
          translation,
          src_tokens: srcTokens,
          tgt_tokens: tgtTokens,
        },
      ],
      source_lang: 'nl',
      target_lang: 'en',
    }),
  });

  if (!resp.ok) {
    throw new Error(`Hetzner align failed: ${resp.status} ${await resp.text()}`);
  }

  const data = (await resp.json()) as {
    alignments: { original: string; alignments: RawAlignment }[];
  };
  return data.alignments[0].alignments;
}

// ============================================================================
// Union-Find grouping — direct port of webapp/src/lib/alignmentUtils.ts
// (kept self-contained so the experiment script has no webapp imports)
// ============================================================================

interface AlignmentGroup {
  sourceWords: number[];
  targetWords: number[];
  groupId: number;
}

function convertSimAlignToGroups(
  raw: RawAlignment,
  srcTokens: string[],
  _tgtTokens: string[],
): AlignmentGroup[] {
  const { fwd = [], primary = [] } = raw;

  const sourceToTargets = new Map<number, Set<number>>();
  for (const [s, t] of primary) {
    if (!sourceToTargets.has(s)) sourceToTargets.set(s, new Set());
    sourceToTargets.get(s)!.add(t);
  }
  for (const [s, t] of fwd) {
    if (!sourceToTargets.has(s)) sourceToTargets.set(s, new Set([t]));
  }

  const targetToSources = new Map<number, number[]>();
  for (const [s, ts] of sourceToTargets) {
    for (const t of ts) {
      if (!targetToSources.has(t)) targetToSources.set(t, []);
      targetToSources.get(t)!.push(s);
    }
  }

  const parent = new Map<number, number>();
  const find = (x: number): number => {
    if (!parent.has(x)) parent.set(x, x);
    if (parent.get(x)! !== x) parent.set(x, find(parent.get(x)!));
    return parent.get(x)!;
  };
  const union = (a: number, b: number) => {
    const ra = find(a), rb = find(b);
    if (ra !== rb) parent.set(ra, rb);
  };
  for (const s of sourceToTargets.keys()) parent.set(s, s);
  for (const sources of targetToSources.values()) {
    for (let i = 1; i < sources.length; i++) union(sources[0], sources[i]);
  }

  const componentMap = new Map<number, number[]>();
  for (const s of sourceToTargets.keys()) {
    const r = find(s);
    if (!componentMap.has(r)) componentMap.set(r, []);
    componentMap.get(r)!.push(s);
  }

  const groups: AlignmentGroup[] = [];
  let id = 0;
  for (const srcIndices of componentMap.values()) {
    const sorted = srcIndices.sort((a, b) => a - b);
    const allTgt = new Set<number>();
    for (const s of sorted) for (const t of sourceToTargets.get(s)!) allTgt.add(t);
    groups.push({
      sourceWords: sorted,
      targetWords: Array.from(allTgt).sort((a, b) => a - b),
      groupId: id++,
    });
  }

  // Sort by leftmost source word for readable output
  groups.sort((a, b) => a.sourceWords[0] - b.sourceWords[0]);
  return groups;
}

// ============================================================================
// Pretty printing
// ============================================================================

function printTokens(label: string, tokens: string[]) {
  console.log(`\n${label}`);
  console.log(tokens.map((t, i) => `${i}:${t}`).join(' '));
}

function printGroups(
  groups: AlignmentGroup[],
  srcTokens: string[],
  tgtTokens: string[],
) {
  console.log('\n=== Alignment groups ===');
  for (const g of groups) {
    const srcWords = g.sourceWords.map(i => srcTokens[i]).join(' ');
    const tgtWords = g.targetWords.map(i => tgtTokens[i]).join(' ');
    const srcIdx = g.sourceWords.join(',');
    const tgtIdx = g.targetWords.join(',');
    const tag = g.sourceWords.length > 1 || g.targetWords.length > 1 ? ' [multi]' : '';
    console.log(`  [${srcWords}]  →  [${tgtWords}]   (src ${srcIdx} / tgt ${tgtIdx})${tag}`);
  }

  // Find unaligned source words
  const aligned = new Set<number>();
  for (const g of groups) for (const i of g.sourceWords) aligned.add(i);
  const unaligned = srcTokens
    .map((t, i) => (aligned.has(i) ? null : `${i}:${t}`))
    .filter((x): x is string => x !== null);
  if (unaligned.length > 0) {
    console.log(`\n  Unaligned source: ${unaligned.join(' ')}`);
  }
}

function findIdiomMatches(
  groups: AlignmentGroup[],
  srcTokens: string[],
  tgtTokens: string[],
) {
  console.log('\n=== Expected idiom coverage ===\n');
  for (const idiom of EXPECTED_IDIOMS) {
    // Find each surface-form token in source order, no reuse
    const matchedIndices: number[] = [];
    let searchFrom = 0;
    for (const want of idiom.tokens) {
      let found = -1;
      for (let i = searchFrom; i < srcTokens.length; i++) {
        if (srcTokens[i].toLowerCase() === want.toLowerCase()) {
          found = i;
          break;
        }
      }
      if (found === -1) {
        matchedIndices.length = 0;
        break;
      }
      matchedIndices.push(found);
      searchFrom = found + 1;
    }

    if (matchedIndices.length === 0) {
      console.log(`  ?? "${idiom.dutch}" — surface tokens not found, fix expected list`);
      continue;
    }

    // Map each idiom source token to its alignment group + targets
    const groupsForIdiom = new Set<number>();
    const unalignedSrc: number[] = [];
    const idiomTargets = new Set<number>();
    for (const idx of matchedIndices) {
      const g = groups.find(g => g.sourceWords.includes(idx));
      if (!g) {
        unalignedSrc.push(idx);
      } else {
        groupsForIdiom.add(g.groupId);
        for (const t of g.targetWords) idiomTargets.add(t);
      }
    }

    const groupCount = groupsForIdiom.size;
    let status: string;
    if (groupCount === 1 && unalignedSrc.length === 0) {
      status = '✓✓ ONE GROUP, all tokens aligned';
    } else if (groupCount === 1) {
      status = `~  one group but ${unalignedSrc.length} token(s) unaligned`;
    } else {
      status = `✗  split across ${groupCount} groups, ${unalignedSrc.length} unaligned`;
    }

    console.log(`  ${status}`);
    console.log(`      idiom: "${idiom.dutch}" → "${idiom.english}"`);
    console.log(
      `      src:   ${matchedIndices.map(i => `${i}:${srcTokens[i]}`).join(' ')}`,
    );
    console.log(
      `      tgts hit: ${[...idiomTargets].sort((a, b) => a - b).map(i => `${i}:${tgtTokens[i]}`).join(' ') || '(none)'}`,
    );
    if (unalignedSrc.length > 0) {
      console.log(
        `      unaligned: ${unalignedSrc.map(i => `${i}:${srcTokens[i]}`).join(' ')}`,
      );
    }
    console.log('');
  }
}

// ============================================================================
// Main
// ============================================================================

async function main() {
  console.log('='.repeat(80));
  console.log('Idiom alignment experiment — translation + SimAlign only');
  console.log('='.repeat(80));
  console.log(`\nSource (nl, ${TEST_SENTENCE.split(' ').length} words):`);
  console.log(TEST_SENTENCE);

  console.log('\n--- Translating with Groq llama-3.3-70b ---');
  const t0 = Date.now();
  const { translation } = await translateSentence(TEST_SENTENCE, 'nl');
  console.log(`(${Date.now() - t0} ms)`);
  console.log(`\nTranslation:\n${translation}`);

  const srcTokens = tokenize(TEST_SENTENCE);
  const tgtTokens = tokenize(translation);
  printTokens('Source tokens:', srcTokens);
  printTokens('Target tokens:', tgtTokens);

  console.log('\n--- Calling SimAlign on Hetzner ---');
  const t1 = Date.now();
  const raw = await callHetznerAlign(TEST_SENTENCE, translation, srcTokens, tgtTokens);
  console.log(`(${Date.now() - t1} ms)`);
  console.log(`primary pairs: ${raw.primary.length}, fwd pairs: ${raw.fwd.length}`);

  const groups = convertSimAlignToGroups(raw, srcTokens, tgtTokens);
  printGroups(groups, srcTokens, tgtTokens);
  findIdiomMatches(groups, srcTokens, tgtTokens);

  console.log('\n' + '='.repeat(80));
}

main().catch(err => {
  console.error('Experiment failed:', err);
  process.exit(1);
});
