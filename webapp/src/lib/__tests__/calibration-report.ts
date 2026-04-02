/**
 * Calibration report for the vocabulary knowledge model.
 * Run with: npx tsx src/lib/__tests__/calibration-report.ts
 */

import {
  computeDisplayLevel,
  computeFamiliarity,
  computeRetention,
  getKnowledgeState,
  LEVEL_LABELS,
  TIER_THRESHOLDS,
} from '../vocabularyUtils'
import type { VocabEntry } from '@/types/vocabulary'

const DAY = 86400000
const HOUR = 3600000
const NOW = Date.now()

function makeEntry(overrides: Partial<VocabEntry> = {}): VocabEntry {
  return {
    surfaceForm: 'test',
    language: 'nl',
    type: 'word',
    encounterCount: 0,
    encounterTimestamps: [],
    lookupCount: 0,
    lookupTimestamps: [],
    hoverCount: 0,
    hoverTimestamps: [],
    bookIds: [],
    firstSeen: NOW,
    lastSeen: NOW,
    correctionCount: 0,
    frequencyTier: null,
    manualAdjustment: 0,
    ...overrides,
  }
}

/** Generate N unique session timestamps spread across `sessions` different days */
function sessionTimestamps(sessions: number): number[] {
  const ts: number[] = []
  for (let i = 0; i < sessions; i++) {
    ts.push(NOW - i * DAY)
  }
  return ts
}

interface Scenario {
  name: string
  overrides: Partial<VocabEntry>
  daysAgo: number
  expectedFeel: string
}

const scenarios: Scenario[] = [
  // ──── Common paths (passive reading) ─────────────────────────────

  // First encounters
  { name: 'First encounter, tier 1 word', overrides: { encounterCount: 1, frequencyTier: 1, encounterTimestamps: [NOW] }, daysAgo: 0, expectedFeel: 'New (1)' },
  { name: 'First encounter, tier 4 word', overrides: { encounterCount: 1, frequencyTier: 4, encounterTimestamps: [NOW] }, daysAgo: 0, expectedFeel: 'New (1)' },
  { name: 'First encounter, unranked word', overrides: { encounterCount: 1, frequencyTier: null, encounterTimestamps: [NOW] }, daysAgo: 0, expectedFeel: 'New (1)' },

  // Tier 1 encounters, no lookups, seen today
  { name: 'Tier 1, 3 enc, today', overrides: { encounterCount: 3, frequencyTier: 1, encounterTimestamps: [NOW] }, daysAgo: 0, expectedFeel: 'Seen (2)' },
  { name: 'Tier 1, 5 enc, today', overrides: { encounterCount: 5, frequencyTier: 1, encounterTimestamps: [NOW] }, daysAgo: 0, expectedFeel: 'Seen (2)' },
  { name: 'Tier 1, 10 enc, today', overrides: { encounterCount: 10, frequencyTier: 1, encounterTimestamps: [NOW] }, daysAgo: 0, expectedFeel: 'Seen (2)' },
  { name: 'Tier 1, 15 enc, today', overrides: { encounterCount: 15, frequencyTier: 1, encounterTimestamps: [NOW] }, daysAgo: 0, expectedFeel: 'Familiar (4)' },
  { name: 'Tier 1, 20 enc, today', overrides: { encounterCount: 20, frequencyTier: 1, encounterTimestamps: [NOW] }, daysAgo: 0, expectedFeel: 'Familiar (4)' },
  { name: 'Tier 1, 30 enc, today', overrides: { encounterCount: 30, frequencyTier: 1, encounterTimestamps: [NOW] }, daysAgo: 0, expectedFeel: 'Familiar (4)' },
  { name: 'Tier 1, 50 enc, today', overrides: { encounterCount: 50, frequencyTier: 1, encounterTimestamps: [NOW] }, daysAgo: 0, expectedFeel: 'Familiar (4)' },

  // Tier 2 encounters, no lookups, seen today
  { name: 'Tier 2, 5 enc, today', overrides: { encounterCount: 5, frequencyTier: 2, encounterTimestamps: [NOW] }, daysAgo: 0, expectedFeel: 'Seen (2)' },
  { name: 'Tier 2, 10 enc, today', overrides: { encounterCount: 10, frequencyTier: 2, encounterTimestamps: [NOW] }, daysAgo: 0, expectedFeel: 'Seen (2)' },
  { name: 'Tier 2, 20 enc, today', overrides: { encounterCount: 20, frequencyTier: 2, encounterTimestamps: [NOW] }, daysAgo: 0, expectedFeel: 'Seen (2)' },
  { name: 'Tier 2, 30 enc, today', overrides: { encounterCount: 30, frequencyTier: 2, encounterTimestamps: [NOW] }, daysAgo: 0, expectedFeel: 'Familiar (4)' },
  { name: 'Tier 2, 50 enc, today', overrides: { encounterCount: 50, frequencyTier: 2, encounterTimestamps: [NOW] }, daysAgo: 0, expectedFeel: 'Known (5)' },

  // Tier 3 encounters, no lookups, seen today
  { name: 'Tier 3, 10 enc, today', overrides: { encounterCount: 10, frequencyTier: 3, encounterTimestamps: [NOW] }, daysAgo: 0, expectedFeel: 'Seen (2)' },
  { name: 'Tier 3, 20 enc, today', overrides: { encounterCount: 20, frequencyTier: 3, encounterTimestamps: [NOW] }, daysAgo: 0, expectedFeel: 'Seen (2)' },
  { name: 'Tier 3, 35 enc, today', overrides: { encounterCount: 35, frequencyTier: 3, encounterTimestamps: [NOW] }, daysAgo: 0, expectedFeel: 'Familiar (4)' },
  { name: 'Tier 3, 50 enc, today', overrides: { encounterCount: 50, frequencyTier: 3, encounterTimestamps: [NOW] }, daysAgo: 0, expectedFeel: 'Known (5)' },

  // Tier 4 encounters, no lookups, seen today
  { name: 'Tier 4, 15 enc, today', overrides: { encounterCount: 15, frequencyTier: 4, encounterTimestamps: [NOW] }, daysAgo: 0, expectedFeel: 'Seen (2)' },
  { name: 'Tier 4, 30 enc, today', overrides: { encounterCount: 30, frequencyTier: 4, encounterTimestamps: [NOW] }, daysAgo: 0, expectedFeel: 'Seen (2)' },
  { name: 'Tier 4, 50 enc, today', overrides: { encounterCount: 50, frequencyTier: 4, encounterTimestamps: [NOW] }, daysAgo: 0, expectedFeel: 'Known (5)' },

  // Time decay: tier 1 with 15 encounters at different intervals
  { name: 'Tier 1, 15 enc, 1 day ago', overrides: { encounterCount: 15, frequencyTier: 1, encounterTimestamps: [NOW - DAY] }, daysAgo: 1, expectedFeel: 'Familiar (4)' },
  { name: 'Tier 1, 15 enc, 7 days ago', overrides: { encounterCount: 15, frequencyTier: 1, encounterTimestamps: [NOW - 7 * DAY] }, daysAgo: 7, expectedFeel: 'Learning (3)' },
  { name: 'Tier 1, 15 enc, 30 days ago', overrides: { encounterCount: 15, frequencyTier: 1, encounterTimestamps: [NOW - 30 * DAY] }, daysAgo: 30, expectedFeel: 'Learning (3)' },

  // Time decay: tier 2 with 30 encounters at different intervals
  { name: 'Tier 2, 30 enc, 7 days ago', overrides: { encounterCount: 30, frequencyTier: 2, encounterTimestamps: [NOW - 7 * DAY] }, daysAgo: 7, expectedFeel: 'Familiar (4)' },
  { name: 'Tier 2, 30 enc, 30 days ago', overrides: { encounterCount: 30, frequencyTier: 2, encounterTimestamps: [NOW - 30 * DAY] }, daysAgo: 30, expectedFeel: 'Learning (3)' },

  // ──── Active learning paths ──────────────────────────────────────

  { name: 'Looked up once, today', overrides: { encounterCount: 1, lookupCount: 1, encounterTimestamps: [NOW] }, daysAgo: 0, expectedFeel: 'Seen (2)' },
  { name: 'Looked up twice, today', overrides: { encounterCount: 2, lookupCount: 2, encounterTimestamps: [NOW] }, daysAgo: 0, expectedFeel: 'Seen (2)' },
  { name: 'Looked up 5 times, today', overrides: { encounterCount: 5, lookupCount: 5, encounterTimestamps: [NOW] }, daysAgo: 0, expectedFeel: 'Learning (3)' },
  { name: 'Looked up + hovered 3x, today', overrides: { encounterCount: 3, lookupCount: 2, hoverCount: 3, encounterTimestamps: [NOW] }, daysAgo: 0, expectedFeel: 'Learning (3)' },
  { name: 'Looked up + hovered 10x, today', overrides: { encounterCount: 5, lookupCount: 3, hoverCount: 10, encounterTimestamps: [NOW] }, daysAgo: 0, expectedFeel: 'Known (5)' },
  { name: 'Correction: looked up known word', overrides: { encounterCount: 20, lookupCount: 3, correctionCount: 2, frequencyTier: 1, encounterTimestamps: [NOW] }, daysAgo: 0, expectedFeel: 'Familiar (4)' },

  // ──── Passive path qualification ─────────────────────────────────

  { name: 'Passive: T1, 5 enc, 2 sessions (qualifies)', overrides: { encounterCount: 5, frequencyTier: 1, encounterTimestamps: sessionTimestamps(2) }, daysAgo: 0, expectedFeel: 'Familiar (4)' },
  { name: 'Passive: T1, 5 enc, 1 session (no qualify)', overrides: { encounterCount: 5, frequencyTier: 1, encounterTimestamps: [NOW] }, daysAgo: 0, expectedFeel: 'Seen (2)' },
  { name: 'Passive: T2, 10 enc, 3 sessions (qualifies)', overrides: { encounterCount: 10, frequencyTier: 2, encounterTimestamps: sessionTimestamps(3) }, daysAgo: 0, expectedFeel: 'Familiar (4)' },
  { name: 'Passive: T2, 10 enc, 2 sessions (no qualify)', overrides: { encounterCount: 10, frequencyTier: 2, encounterTimestamps: sessionTimestamps(2) }, daysAgo: 0, expectedFeel: 'Seen (2)' },
  { name: 'Passive: T3, 15 enc, 3 sessions', overrides: { encounterCount: 15, frequencyTier: 3, encounterTimestamps: sessionTimestamps(3) }, daysAgo: 0, expectedFeel: 'Familiar (4)' },
  { name: 'Passive: T4, 20 enc, 4 sessions', overrides: { encounterCount: 20, frequencyTier: 4, encounterTimestamps: sessionTimestamps(4) }, daysAgo: 0, expectedFeel: 'Familiar (4)' },
  { name: 'Passive: T4, 20 enc, 3 sessions (no qualify)', overrides: { encounterCount: 20, frequencyTier: 4, encounterTimestamps: sessionTimestamps(3) }, daysAgo: 0, expectedFeel: 'Seen (2)' },
  { name: 'Passive: unranked, 20 enc, 4 sessions (no tier)', overrides: { encounterCount: 20, frequencyTier: null, encounterTimestamps: sessionTimestamps(4) }, daysAgo: 0, expectedFeel: 'Seen (2)' },

  // ──── Manual adjustment ──────────────────────────────────────────

  { name: 'Rare word, 30 enc + promote +5', overrides: { encounterCount: 30, frequencyTier: 4, manualAdjustment: 5, encounterTimestamps: [NOW] }, daysAgo: 0, expectedFeel: 'Familiar (4)' },
  { name: 'Rare word, 30 enc + promote +10', overrides: { encounterCount: 30, frequencyTier: 4, manualAdjustment: 10, encounterTimestamps: [NOW] }, daysAgo: 0, expectedFeel: 'Familiar (4)' },
  { name: 'Rare word, 30 enc + promote +15', overrides: { encounterCount: 30, frequencyTier: 4, manualAdjustment: 15, encounterTimestamps: [NOW] }, daysAgo: 0, expectedFeel: 'Familiar (4)' },
  { name: 'Rare word, 30 enc + promote +20', overrides: { encounterCount: 30, frequencyTier: 4, manualAdjustment: 20, encounterTimestamps: [NOW] }, daysAgo: 0, expectedFeel: 'Known (5)' },
  { name: 'Known word demoted -20', overrides: { encounterCount: 50, frequencyTier: 1, manualAdjustment: -20, encounterTimestamps: [NOW] }, daysAgo: 0, expectedFeel: 'Familiar (4)' },
  { name: 'Multiple promotes stacked +30', overrides: { encounterCount: 10, frequencyTier: 3, manualAdjustment: 30, encounterTimestamps: [NOW] }, daysAgo: 0, expectedFeel: 'Familiar (4)' },
  { name: 'Multiple promotes stacked +50', overrides: { encounterCount: 10, frequencyTier: 3, manualAdjustment: 50, encounterTimestamps: [NOW] }, daysAgo: 0, expectedFeel: 'Known (5)' },

  // ──── Edge cases ─────────────────────────────────────────────────

  { name: 'Zero everything', overrides: {}, daysAgo: 0, expectedFeel: 'New (1)' },
  { name: 'Huge encounter count (500)', overrides: { encounterCount: 500, frequencyTier: 1, encounterTimestamps: [NOW] }, daysAgo: 0, expectedFeel: 'Known (5)' },
  { name: 'Very old word (365 days)', overrides: { encounterCount: 30, frequencyTier: 1, encounterTimestamps: [NOW - 365 * DAY] }, daysAgo: 365, expectedFeel: 'Learning (3)' },
  { name: 'High familiarity but very old (180d)', overrides: { encounterCount: 80, lookupCount: 5, frequencyTier: 1, encounterTimestamps: [NOW - 180 * DAY] }, daysAgo: 180, expectedFeel: 'Learning (3)' },
  { name: 'Just below tier 1 threshold (fam=14)', overrides: { encounterCount: 14, frequencyTier: 1, encounterTimestamps: [NOW] }, daysAgo: 0, expectedFeel: 'Seen (2)' },
  { name: 'Just at tier 1 threshold (fam=15)', overrides: { encounterCount: 15, frequencyTier: 1, encounterTimestamps: [NOW] }, daysAgo: 0, expectedFeel: 'Familiar (4)' },
  { name: 'Just below tier 2 threshold (fam=24)', overrides: { encounterCount: 24, frequencyTier: 2, encounterTimestamps: [NOW] }, daysAgo: 0, expectedFeel: 'Seen (2)' },
  { name: 'Just at tier 2 threshold (fam=25)', overrides: { encounterCount: 25, frequencyTier: 2, encounterTimestamps: [NOW] }, daysAgo: 0, expectedFeel: 'Familiar (4)' },
  { name: 'Just below tier 4 threshold (fam=49)', overrides: { encounterCount: 49, frequencyTier: 4, encounterTimestamps: [NOW] }, daysAgo: 0, expectedFeel: 'Seen (2)' },
  { name: 'Just at tier 4 threshold (fam=50)', overrides: { encounterCount: 50, frequencyTier: 4, encounterTimestamps: [NOW] }, daysAgo: 0, expectedFeel: 'Known (5)' },
  { name: 'Lots of corrections drag down', overrides: { encounterCount: 30, lookupCount: 5, correctionCount: 10, frequencyTier: 1, encounterTimestamps: [NOW] }, daysAgo: 0, expectedFeel: 'Familiar (4)' },
  { name: 'ManualAdj exactly at boundary (T1: fam reaches 15)', overrides: { encounterCount: 10, manualAdjustment: 5, frequencyTier: 1, encounterTimestamps: [NOW] }, daysAgo: 0, expectedFeel: 'Familiar (4)' },
  { name: 'ManualAdj one below boundary (T1: fam=14)', overrides: { encounterCount: 10, manualAdjustment: 4, frequencyTier: 1, encounterTimestamps: [NOW] }, daysAgo: 0, expectedFeel: 'Seen (2)' },

  // ──── Time decay scenarios ───────────────────────────────────────

  // Level 5 word decaying over time (fam >= 80, needs known state)
  { name: 'Level 5 word, 1 day ago', overrides: { encounterCount: 80, lookupCount: 3, frequencyTier: 1, encounterTimestamps: sessionTimestamps(5) }, daysAgo: 1, expectedFeel: 'Known (5)' },
  { name: 'Level 5 word, 7 days ago', overrides: { encounterCount: 80, lookupCount: 3, frequencyTier: 1, encounterTimestamps: sessionTimestamps(5) }, daysAgo: 7, expectedFeel: 'Known (5)' },
  { name: 'Level 5 word, 14 days ago', overrides: { encounterCount: 80, lookupCount: 3, frequencyTier: 1, encounterTimestamps: sessionTimestamps(5) }, daysAgo: 14, expectedFeel: 'Known (5)' },
  { name: 'Level 5 word, 30 days ago', overrides: { encounterCount: 80, lookupCount: 3, frequencyTier: 1, encounterTimestamps: sessionTimestamps(5) }, daysAgo: 30, expectedFeel: 'Familiar (4)' },
  { name: 'Level 5 word, 90 days ago', overrides: { encounterCount: 80, lookupCount: 3, frequencyTier: 1, encounterTimestamps: sessionTimestamps(5) }, daysAgo: 90, expectedFeel: 'Learning (3)' },

  // Level 4 word decaying over time (fam < 80, known state)
  { name: 'Level 4 word, 1 day ago', overrides: { encounterCount: 30, lookupCount: 3, frequencyTier: 1, encounterTimestamps: sessionTimestamps(3) }, daysAgo: 1, expectedFeel: 'Familiar (4)' },
  { name: 'Level 4 word, 7 days ago', overrides: { encounterCount: 30, lookupCount: 3, frequencyTier: 1, encounterTimestamps: sessionTimestamps(3) }, daysAgo: 7, expectedFeel: 'Familiar (4)' },
  { name: 'Level 4 word, 14 days ago', overrides: { encounterCount: 30, lookupCount: 3, frequencyTier: 1, encounterTimestamps: sessionTimestamps(3) }, daysAgo: 14, expectedFeel: 'Learning (3)' },
  { name: 'Level 4 word, 30 days ago', overrides: { encounterCount: 30, lookupCount: 3, frequencyTier: 1, encounterTimestamps: sessionTimestamps(3) }, daysAgo: 30, expectedFeel: 'Learning (3)' },
  { name: 'Level 4 word, 90 days ago', overrides: { encounterCount: 30, lookupCount: 3, frequencyTier: 1, encounterTimestamps: sessionTimestamps(3) }, daysAgo: 90, expectedFeel: 'Learning (3)' },

  // How long until a level 5 word drops to level 3?
  { name: 'Level 5 decay: 60 days', overrides: { encounterCount: 80, lookupCount: 3, frequencyTier: 1, encounterTimestamps: sessionTimestamps(5) }, daysAgo: 60, expectedFeel: 'Learning (3)' },
  { name: 'Level 5 decay: 120 days', overrides: { encounterCount: 80, lookupCount: 3, frequencyTier: 1, encounterTimestamps: sessionTimestamps(5) }, daysAgo: 120, expectedFeel: 'Learning (3)' },
  { name: 'Level 5 decay: 180 days', overrides: { encounterCount: 80, lookupCount: 3, frequencyTier: 1, encounterTimestamps: sessionTimestamps(5) }, daysAgo: 180, expectedFeel: 'Learning (3)' },
  { name: 'Level 5 decay: 365 days', overrides: { encounterCount: 80, lookupCount: 3, frequencyTier: 1, encounterTimestamps: sessionTimestamps(5) }, daysAgo: 365, expectedFeel: 'Learning (3)' },
]

// ──── Run report ───────────────────────────────────────────────────

function pad(s: string, n: number): string {
  return s.length >= n ? s : s + ' '.repeat(n - s.length)
}

function rpad(s: string, n: number): string {
  return s.length >= n ? s : ' '.repeat(n - s.length) + s
}

const header = '| # | Scenario | Tier | Enc | Look | Hov | Corr | Adj | Days ago | Familiarity | Retention | State | Level | Label | Expected Feel |'
const sep    = '|---|----------|------|-----|------|-----|------|-----|----------|-------------|-----------|-------|-------|-------|---------------|'

console.log('# Vocabulary Model Calibration Report\n')
console.log(`Generated: ${new Date().toISOString()}\n`)
console.log('Formula: `familiarity = enc*1 + lookup*5 + hover*3 - correction*3 + manualAdj`')
console.log('Retention: `R = e^(-elapsed / S)` where `S = 86400000 * (1 + fam/10)^1.5`')
console.log(`Tier thresholds: T1=${TIER_THRESHOLDS[1]}, T2=${TIER_THRESHOLDS[2]}, T3=${TIER_THRESHOLDS[3]}, T4=${TIER_THRESHOLDS[4]}\n`)
console.log(header)
console.log(sep)

for (let i = 0; i < scenarios.length; i++) {
  const s = scenarios[i]
  const entry = makeEntry({
    ...s.overrides,
    lastSeen: NOW - s.daysAgo * DAY,
  })
  const now = NOW

  const familiarity = computeFamiliarity(entry)
  const retention = computeRetention(entry, now)
  const state = getKnowledgeState(entry, now)
  const level = computeDisplayLevel(entry, now)
  const label = LEVEL_LABELS[level]

  const tier = entry.frequencyTier !== null ? String(entry.frequencyTier) : '-'

  console.log(
    `| ${rpad(String(i + 1), 2)} ` +
    `| ${pad(s.name, 48)} ` +
    `| ${rpad(tier, 4)} ` +
    `| ${rpad(String(entry.encounterCount), 3)} ` +
    `| ${rpad(String(entry.lookupCount), 4)} ` +
    `| ${rpad(String(entry.hoverCount), 3)} ` +
    `| ${rpad(String(entry.correctionCount), 4)} ` +
    `| ${rpad(String(entry.manualAdjustment), 3)} ` +
    `| ${rpad(String(s.daysAgo), 8)} ` +
    `| ${rpad(String(familiarity), 11)} ` +
    `| ${rpad(retention.toFixed(4), 9)} ` +
    `| ${pad(state, 5)} ` +
    `| ${rpad(String(level), 5)} ` +
    `| ${pad(label, 5)} ` +
    `| ${pad(s.expectedFeel, 13)} |`
  )
}

console.log(`\nTotal scenarios: ${scenarios.length}`)

// Summary: count mismatches between actual level and expected feel
let mismatches = 0
const mismatchList: string[] = []
for (let i = 0; i < scenarios.length; i++) {
  const s = scenarios[i]
  const entry = makeEntry({
    ...s.overrides,
    lastSeen: NOW - s.daysAgo * DAY,
  })
  const level = computeDisplayLevel(entry, NOW)
  const label = LEVEL_LABELS[level]
  const actual = `${label} (${level})`
  if (actual !== s.expectedFeel) {
    mismatches++
    mismatchList.push(`  - #${i + 1} "${s.name}": expected ${s.expectedFeel}, got ${actual}`)
  }
}

console.log(`\n## Mismatches: ${mismatches} / ${scenarios.length}\n`)
if (mismatchList.length > 0) {
  console.log('These scenarios differ from the "expected feel" judgment:\n')
  for (const line of mismatchList) {
    console.log(line)
  }
} else {
  console.log('All scenarios match expected feel.')
}
