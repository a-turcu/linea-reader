import { describe, it, expect } from 'vitest'
import {
  computeFamiliarity,
  computeRetention,
  getKnowledgeState,
  getRetentionState,
  estimateKnowledgeState,
  aggregateTimestamps,
  calculateCoverage,
  computeSentenceCoverage,
  computeDisplayLevel,
  LEVEL_LABELS,
  TIER_THRESHOLDS,
  PASSIVE_PATH_REQUIREMENTS,
} from '../vocabularyUtils'
import type { VocabEntry, KnowledgeState } from '@/types/vocabulary'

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
    firstSeen: Date.now(),
    lastSeen: Date.now(),
    correctionCount: 0,
    frequencyTier: null,
    manualAdjustment: 0,
    ...overrides,
  }
}

const DAY = 86400000 // 1 day in ms
const HOUR = 3600000

// ─── computeFamiliarity ────────────────────────────────────────────

describe('computeFamiliarity', () => {
  it('returns 0 for fresh entry (no encounters, no lookups, no hovers)', () => {
    expect(computeFamiliarity(makeEntry())).toBe(0)
  })

  it('adds 1 per encounter', () => {
    expect(computeFamiliarity(makeEntry({ encounterCount: 10 }))).toBe(10)
  })

  it('adds 5 per lookup', () => {
    expect(computeFamiliarity(makeEntry({ lookupCount: 3 }))).toBe(15)
  })

  it('adds 3 per hover', () => {
    expect(computeFamiliarity(makeEntry({ hoverCount: 4 }))).toBe(12)
  })

  it('subtracts 3 per correction', () => {
    expect(computeFamiliarity(makeEntry({
      encounterCount: 10,
      correctionCount: 2,
    }))).toBe(10 - 6) // 10*1 - 2*3 = 4
  })

  it('combines all signal types', () => {
    // 5*1 + 2*5 + 3*3 - 1*3 = 5 + 10 + 9 - 3 = 21
    expect(computeFamiliarity(makeEntry({
      encounterCount: 5,
      lookupCount: 2,
      hoverCount: 3,
      correctionCount: 1,
    }))).toBe(21)
  })

  it('clamps to 0 when corrections outweigh positives', () => {
    expect(computeFamiliarity(makeEntry({
      encounterCount: 1,
      correctionCount: 5,
    }))).toBe(0)
  })

  it('caps at 100', () => {
    expect(computeFamiliarity(makeEntry({
      encounterCount: 50,
      lookupCount: 20,
      hoverCount: 10,
    }))).toBe(100)
  })
})

// ─── computeRetention ──────────────────────────────────────────────

describe('computeRetention', () => {
  it('returns 0 for no encounters and no lookups', () => {
    const entry = makeEntry({ encounterCount: 0, lookupCount: 0 })
    expect(computeRetention(entry, Date.now())).toBe(0)
  })

  it('returns ~1.0 when just seen (elapsed = 0)', () => {
    const now = Date.now()
    const entry = makeEntry({
      encounterCount: 3,
      lastSeen: now,
    })
    expect(computeRetention(entry, now)).toBeCloseTo(1.0, 2)
  })

  it('higher familiarity leads to slower decay', () => {
    const now = Date.now()
    const twoDaysAgo = now - 2 * DAY

    const lowFam = makeEntry({
      encounterCount: 2, // familiarity = 2
      lastSeen: twoDaysAgo,
    })
    const highFam = makeEntry({
      encounterCount: 10,
      lookupCount: 5,
      hoverCount: 3, // familiarity = 10 + 25 + 9 = 44
      lastSeen: twoDaysAgo,
    })

    const Rlow = computeRetention(lowFam, now)
    const Rhigh = computeRetention(highFam, now)
    expect(Rhigh).toBeGreaterThan(Rlow)
  })

  it('clamps to 1.0 when lastSeen is in the future (clock skew)', () => {
    const now = Date.now()
    const entry = makeEntry({
      encounterCount: 5,
      lastSeen: now + HOUR,
    })
    expect(computeRetention(entry, now)).toBe(1.0)
  })

  it('familiarity 100 retains well after ~13 days', () => {
    const now = Date.now()
    // familiarity = 100: encounterCount=50 + lookupCount=10 => 50 + 50 = 100
    const entry = makeEntry({
      encounterCount: 50,
      lookupCount: 10,
      lastSeen: now - 13 * DAY,
    })
    const R = computeRetention(entry, now)
    // S = 86400000 * (1 + 100/10)^1.5 = 86400000 * 11^1.5 ≈ 86400000 * 36.48
    // elapsed = 13 * 86400000
    // R = e^(-13*DAY / (DAY * 36.48)) = e^(-13/36.48) ≈ e^(-0.356) ≈ 0.70
    expect(R).toBeGreaterThan(0.5)
    expect(R).toBeLessThan(0.9)
  })

  it('familiarity 1 drops within a day', () => {
    const now = Date.now()
    const entry = makeEntry({
      encounterCount: 1, // familiarity = 1
      lastSeen: now - DAY,
    })
    const R = computeRetention(entry, now)
    // S = DAY * (1 + 0.1)^1.5 = DAY * 1.1^1.5 ≈ DAY * 1.153
    // R = e^(-DAY / (DAY * 1.153)) = e^(-0.867) ≈ 0.42
    expect(R).toBeLessThan(0.5)
  })

  it('returns > 0 when lookupCount > 0 even with zero encounters', () => {
    const now = Date.now()
    const entry = makeEntry({
      encounterCount: 0,
      lookupCount: 1,
      lastSeen: now,
    })
    // Should not return 0 — lookups contribute to familiarity
    expect(computeRetention(entry, now)).toBeCloseTo(1.0, 2)
  })
})

// ─── getKnowledgeState ─────────────────────────────────────────────

describe('getKnowledgeState', () => {
  it('returns unknown for entry below tier threshold', () => {
    const now = Date.now()
    // Tier 1 threshold = 15, familiarity = 5*1 = 5 (below)
    const entry = makeEntry({
      encounterCount: 5,
      frequencyTier: 1,
      lastSeen: now,
    })
    expect(getKnowledgeState(entry, now)).toBe('unknown')
  })

  it('returns recognized when threshold met but R is low', () => {
    const now = Date.now()
    // Tier 1 threshold = 15, familiarity = 15*1 = 15 (meets threshold)
    // But lastSeen was 30 days ago → R will be low
    const entry = makeEntry({
      encounterCount: 15,
      frequencyTier: 1,
      lastSeen: now - 30 * DAY,
    })
    expect(getKnowledgeState(entry, now)).toBe('recognized')
  })

  it('returns known when threshold met and R >= 0.7', () => {
    const now = Date.now()
    // Tier 1 threshold = 15, familiarity = 15 (meets threshold)
    // lastSeen = now → R ≈ 1.0
    const entry = makeEntry({
      encounterCount: 15,
      frequencyTier: 1,
      lastSeen: now,
    })
    expect(getKnowledgeState(entry, now)).toBe('known')
  })

  it('uses tier 4 threshold (50) for unranked words (frequencyTier = null)', () => {
    const now = Date.now()
    // Unranked → use tier 4 threshold (50)
    // familiarity = 40 (below 50)
    const entry = makeEntry({
      encounterCount: 40,
      frequencyTier: null,
      lastSeen: now,
    })
    expect(getKnowledgeState(entry, now)).toBe('unknown')
  })

  it('unranked word with familiarity >= 50 and high R is known', () => {
    const now = Date.now()
    const entry = makeEntry({
      encounterCount: 50,
      frequencyTier: null,
      lastSeen: now,
    })
    expect(getKnowledgeState(entry, now)).toBe('known')
  })

  it('qualifies via passive path (high-frequency word, many encounters, no lookups/hovers)', () => {
    const now = Date.now()
    // Tier 1 passive: 5 encounters, 2 sessions; familiarity = 5 (below tier 1 threshold of 15)
    // But qualifies via passive path
    const entry = makeEntry({
      encounterCount: 5,
      encounterTimestamps: [now, now - DAY], // 2 distinct session timestamps
      lookupCount: 0,
      hoverCount: 0,
      frequencyTier: 1,
      lastSeen: now,
    })
    // Passive path qualifies, R ≈ 1.0 → known
    expect(getKnowledgeState(entry, now)).toBe('known')
  })

  it('passive path does not qualify if word has lookups', () => {
    const now = Date.now()
    const entry = makeEntry({
      encounterCount: 5,
      encounterTimestamps: [now, now - DAY],
      lookupCount: 1, // disqualifies passive path
      hoverCount: 0,
      frequencyTier: 1,
      lastSeen: now,
    })
    // familiarity = 5*1 + 1*5 = 10, below tier 1 threshold of 15
    // passive path disqualified (has lookups)
    expect(getKnowledgeState(entry, now)).toBe('unknown')
  })

  it('passive path does not qualify if word has hovers', () => {
    const now = Date.now()
    const entry = makeEntry({
      encounterCount: 5,
      encounterTimestamps: [now, now - DAY],
      lookupCount: 0,
      hoverCount: 1, // disqualifies passive path
      frequencyTier: 1,
      lastSeen: now,
    })
    // familiarity = 5 + 3 = 8, below tier 1 threshold of 15
    // passive path disqualified (has hovers)
    expect(getKnowledgeState(entry, now)).toBe('unknown')
  })

  it('passive path requires frequencyTier to be set', () => {
    const now = Date.now()
    const entry = makeEntry({
      encounterCount: 20,
      encounterTimestamps: [now, now - DAY, now - 2 * DAY, now - 3 * DAY],
      lookupCount: 0,
      hoverCount: 0,
      frequencyTier: null, // no tier → can't use passive path
      lastSeen: now,
    })
    // familiarity = 20, but null tier uses threshold 50 → below threshold
    // passive path disqualified (no tier)
    expect(getKnowledgeState(entry, now)).toBe('unknown')
  })

  it('passive path recognized when qualified but low R', () => {
    const now = Date.now()
    const entry = makeEntry({
      encounterCount: 5,
      encounterTimestamps: [now - 30 * DAY, now - 31 * DAY],
      lookupCount: 0,
      hoverCount: 0,
      frequencyTier: 1,
      lastSeen: now - 30 * DAY,
    })
    // Passive path qualifies, but R is very low → recognized
    expect(getKnowledgeState(entry, now)).toBe('recognized')
  })
})

// ─── getRetentionState ─────────────────────────────────────────────

describe('getRetentionState', () => {
  it('R < 0.2 -> unknown', () => {
    expect(getRetentionState(0.0)).toBe('unknown')
    expect(getRetentionState(0.1)).toBe('unknown')
    expect(getRetentionState(0.19)).toBe('unknown')
  })

  it('0.2 <= R < 0.7 -> recognized', () => {
    expect(getRetentionState(0.2)).toBe('recognized')
    expect(getRetentionState(0.5)).toBe('recognized')
    expect(getRetentionState(0.69)).toBe('recognized')
  })

  it('R >= 0.7 -> known', () => {
    expect(getRetentionState(0.7)).toBe('known')
    expect(getRetentionState(1.0)).toBe('known')
  })
})

// ─── computeSentenceCoverage ───────────────────────────────────────

describe('computeSentenceCoverage', () => {
  it('returns 0 for empty tokens', () => {
    const cache = new Map<string, boolean>()
    expect(computeSentenceCoverage([], 'nl', cache)).toBe(0)
  })

  it('returns 0 when no tokens qualify (none in cache)', () => {
    const cache = new Map<string, boolean>()
    expect(computeSentenceCoverage(['de', 'kat', 'zit'], 'nl', cache)).toBe(0)
  })

  it('returns 1 when all tokens qualify', () => {
    const cache = new Map<string, boolean>([
      ['de_nl', true],
      ['kat_nl', true],
      ['zit_nl', true],
    ])
    expect(computeSentenceCoverage(['de', 'kat', 'zit'], 'nl', cache)).toBe(1)
  })

  it('returns correct fraction', () => {
    const cache = new Map<string, boolean>([
      ['de_nl', true],
      ['kat_nl', false], // in cache but not known
    ])
    // 1 known out of 3 unique tokens
    expect(computeSentenceCoverage(['de', 'kat', 'zit'], 'nl', cache)).toBeCloseTo(1 / 3)
  })

  it('is case-insensitive', () => {
    const cache = new Map<string, boolean>([
      ['de_nl', true],
      ['kat_nl', true],
    ])
    expect(computeSentenceCoverage(['De', 'Kat'], 'nl', cache)).toBe(1)
  })

  it('deduplicates tokens', () => {
    const cache = new Map<string, boolean>([
      ['de_nl', true],
    ])
    // "de" appears twice but counts as 1 unique out of 2 unique
    expect(computeSentenceCoverage(['de', 'kat', 'de'], 'nl', cache)).toBeCloseTo(0.5)
  })

  it('skipSet excludes tokens from counting', () => {
    const cache = new Map<string, boolean>([
      ['de_nl', true],
    ])
    const skipSet = new Set(['jan_nl'])
    // 3 tokens: de, kat, jan. Jan is skipped → counted: de (known), kat (unknown) → 1/2
    expect(computeSentenceCoverage(['de', 'kat', 'Jan'], 'nl', cache, skipSet)).toBeCloseTo(0.5)
  })

  it('returns 0 when all tokens are skipped', () => {
    const cache = new Map<string, boolean>()
    const skipSet = new Set(['de_nl', 'kat_nl'])
    expect(computeSentenceCoverage(['de', 'kat'], 'nl', cache, skipSet)).toBe(0)
  })
})

// ─── aggregateTimestamps ───────────────────────────────────────────

describe('aggregateTimestamps', () => {
  it('returns own timestamps sorted descending when no lemma entries provided', () => {
    const entry = makeEntry({
      encounterTimestamps: [100, 200, 300],
    })
    const result = aggregateTimestamps(entry, [])
    expect(result).toEqual([300, 200, 100])
  })

  it('aggregates timestamps from all surface forms sharing a lemma', () => {
    const entry = makeEntry({
      surfaceForm: 'boek',
      lemma: 'boek',
      encounterTimestamps: [300, 100],
    })
    const siblings: VocabEntry[] = [
      makeEntry({
        surfaceForm: 'boeken',
        lemma: 'boek',
        encounterTimestamps: [200, 50],
      }),
    ]
    const result = aggregateTimestamps(entry, siblings)
    expect(result).toEqual([300, 200, 100, 50])
  })

  it('trims to 10 most recent timestamps', () => {
    const entry = makeEntry({
      encounterTimestamps: [10, 9, 8, 7, 6, 5, 4, 3, 2, 1],
    })
    const siblings: VocabEntry[] = [
      makeEntry({ encounterTimestamps: [11, 12] }),
    ]
    const result = aggregateTimestamps(entry, siblings)
    expect(result).toHaveLength(10)
    expect(result[0]).toBe(12)
    expect(result[9]).toBe(3)
  })
})

// ─── calculateCoverage ─────────────────────────────────────────────

describe('calculateCoverage', () => {
  it('returns 0 for empty token list', () => {
    expect(calculateCoverage([], new Set(), 'nl')).toBe(0)
  })

  it('returns 0 when no tokens are known', () => {
    expect(calculateCoverage(['het', 'boek'], new Set(), 'nl')).toBe(0)
  })

  it('returns 1 when all tokens are known', () => {
    const knownSet = new Set(['het_nl', 'boek_nl'])
    expect(calculateCoverage(['het', 'boek'], knownSet, 'nl')).toBe(1)
  })

  it('returns correct fraction for partial coverage', () => {
    const knownSet = new Set(['het_nl'])
    expect(calculateCoverage(['het', 'boek'], knownSet, 'nl')).toBe(0.5)
  })

  it('is case-insensitive (lowercases tokens before lookup)', () => {
    const knownSet = new Set(['het_nl'])
    expect(calculateCoverage(['Het', 'Boek'], knownSet, 'nl')).toBe(0.5)
  })

  it('handles different languages independently', () => {
    const knownSet = new Set(['die_nl'])
    expect(calculateCoverage(['die'], knownSet, 'de')).toBe(0)
  })

  it('handles duplicate tokens correctly', () => {
    const knownSet = new Set(['het_nl'])
    expect(calculateCoverage(['het', 'boek', 'het'], knownSet, 'nl')).toBeCloseTo(2 / 3)
  })
})

// ─── Constants ─────────────────────────────────────────────────────

describe('constants', () => {
  it('TIER_THRESHOLDS has correct values', () => {
    expect(TIER_THRESHOLDS[1]).toBe(15)
    expect(TIER_THRESHOLDS[2]).toBe(25)
    expect(TIER_THRESHOLDS[3]).toBe(35)
    expect(TIER_THRESHOLDS[4]).toBe(50)
  })

  it('PASSIVE_PATH_REQUIREMENTS has correct values', () => {
    expect(PASSIVE_PATH_REQUIREMENTS[1]).toEqual({ encounters: 5, sessions: 2 })
    expect(PASSIVE_PATH_REQUIREMENTS[2]).toEqual({ encounters: 10, sessions: 3 })
    expect(PASSIVE_PATH_REQUIREMENTS[3]).toEqual({ encounters: 15, sessions: 3 })
    expect(PASSIVE_PATH_REQUIREMENTS[4]).toEqual({ encounters: 20, sessions: 4 })
  })
})

// ─── computeFamiliarity with manualAdjustment ─────────────────────

describe('computeFamiliarity with manualAdjustment', () => {
  it('adds manualAdjustment to familiarity', () => {
    expect(computeFamiliarity(makeEntry({
      encounterCount: 10,
      manualAdjustment: 15,
    }))).toBe(25)
  })

  it('negative manualAdjustment reduces familiarity', () => {
    expect(computeFamiliarity(makeEntry({
      encounterCount: 10,
      manualAdjustment: -5,
    }))).toBe(5)
  })

  it('clamps to 0 with large negative adjustment', () => {
    expect(computeFamiliarity(makeEntry({
      encounterCount: 5,
      manualAdjustment: -20,
    }))).toBe(0)
  })

  it('treats undefined manualAdjustment as 0', () => {
    const entry = makeEntry({ encounterCount: 10 })
    delete (entry as unknown as Record<string, unknown>).manualAdjustment
    expect(computeFamiliarity(entry)).toBe(10)
  })
})

// ─── computeDisplayLevel ──────────────────────────────────────────

describe('computeDisplayLevel', () => {
  const now = Date.now()

  it('returns 1 (New) for low familiarity, no lookups', () => {
    // fam=1, lookups=0 → level 1
    const entry = makeEntry({ encounterCount: 1, lastSeen: now })
    expect(computeDisplayLevel(entry, now)).toBe(1)
  })

  it('returns 2 (Seen) for looked-up word even with low encounters', () => {
    // fam = 1 + 5 = 6, lookupCount > 0 → not level 1, fam < 20 → level 2
    const entry = makeEntry({ encounterCount: 1, lookupCount: 1, lastSeen: now })
    expect(computeDisplayLevel(entry, now)).toBe(2)
  })

  it('returns 2 (Seen) for moderate passive encounters', () => {
    // fam=10, lookups=0 → fam >= 5 so not level 1, fam < 20 → level 2
    const entry = makeEntry({ encounterCount: 10, lastSeen: now })
    expect(computeDisplayLevel(entry, now)).toBe(2)
  })

  it('returns 3 (Learning) for fam 20-39 with fresh retention', () => {
    // fam=25, R~1.0 → fam >= 20 so not level 2, fam < 40 → level 3
    const entry = makeEntry({ encounterCount: 25, lastSeen: now })
    expect(computeDisplayLevel(entry, now)).toBe(3)
  })

  it('returns 3 (Learning) for high familiarity but low retention', () => {
    // fam=45, but seen 30 days ago → R very low (< 0.4) → level 3
    const entry = makeEntry({ encounterCount: 30, lookupCount: 3, lastSeen: now - 30 * DAY })
    expect(computeDisplayLevel(entry, now)).toBe(3)
  })

  it('returns 4 (Familiar) for fam 40-59 with decent retention', () => {
    // fam=45, R~1.0 → level 4
    const entry = makeEntry({ encounterCount: 30, lookupCount: 3, lastSeen: now })
    expect(computeFamiliarity(entry)).toBe(45)
    expect(computeDisplayLevel(entry, now)).toBe(4)
  })

  it('returns 5 (Known) for fam >= 60 and R >= 0.7', () => {
    // fam = 50 + 25 = 75, R~1.0 → level 5
    const entry = makeEntry({ encounterCount: 50, lookupCount: 5, lastSeen: now })
    expect(computeFamiliarity(entry)).toBeGreaterThanOrEqual(60)
    expect(computeDisplayLevel(entry, now)).toBe(5)
  })

  it('manualAdjustment can promote a word to higher level', () => {
    // fam = 5 + 50 = 55, R=1.0 → fam < 60 → level 4
    const entry = makeEntry({
      encounterCount: 5,
      manualAdjustment: 50,
      lastSeen: now,
    })
    expect(computeDisplayLevel(entry, now)).toBeGreaterThanOrEqual(4)
  })

  it('manualAdjustment can demote a word to lower level', () => {
    // fam = 50 + 50 - 80 = 20, R=1.0 → fam < 40 → level 3
    const entry = makeEntry({
      encounterCount: 50,
      lookupCount: 10,
      manualAdjustment: -80,
      lastSeen: now,
    })
    expect(computeDisplayLevel(entry, now)).toBeLessThanOrEqual(3)
  })
})

// ─── LEVEL_LABELS ─────────────────────────────────────────────────

describe('LEVEL_LABELS', () => {
  it('has labels for all 5 levels', () => {
    expect(LEVEL_LABELS[1]).toBe('New')
    expect(LEVEL_LABELS[2]).toBe('Seen')
    expect(LEVEL_LABELS[3]).toBe('Learning')
    expect(LEVEL_LABELS[4]).toBe('Familiar')
    expect(LEVEL_LABELS[5]).toBe('Known')
  })
})
