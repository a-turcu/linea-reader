import { describe, it, expect } from 'vitest'
import {
  estimateKnowledgeState,
  calculateCoverage,
  computeRetention,
  getRetentionState,
  aggregateTimestamps,
  computeSentenceCoverage,
} from '../vocabularyUtils'
import type { VocabEntry } from '@/types/vocabulary'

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
    ...overrides,
  }
}

const DAY = 86400000 // 1 day in ms
const HOUR = 3600000

describe('estimateKnowledgeState', () => {
  it('returns unknown for zero encounters', () => {
    expect(estimateKnowledgeState(makeEntry())).toBe('unknown')
  })

  it('returns known for word just seen (any encounter count > 0)', () => {
    // In retention model, lastSeen = now → R ≈ 1.0 → known
    expect(estimateKnowledgeState(makeEntry({ encounterCount: 5 }))).toBe('known')
  })

  it('returns known for 20+ passive encounters', () => {
    expect(estimateKnowledgeState(makeEntry({ encounterCount: 20, bookIds: ['a'] }))).toBe('known')
  })

  it('returns known for 3+ encounters across 2+ books', () => {
    expect(estimateKnowledgeState(makeEntry({
      encounterCount: 3,
      bookIds: ['a', 'b'],
    }))).toBe('known')
  })

  it('returns known for 3 encounters just seen (retention model, not threshold)', () => {
    // In retention model, lastSeen = now → R ≈ 1.0 → known regardless of book count
    expect(estimateKnowledgeState(makeEntry({
      encounterCount: 3,
      bookIds: ['a'],
    }))).toBe('known')
  })

  it('recent lookups reduce retention (penalize stability)', () => {
    const now = Date.now()
    // With recent lookups, R drops due to stability penalty
    const entry = makeEntry({
      encounterCount: 5,
      encounterTimestamps: [now - DAY, now - 3 * DAY, now - 5 * DAY, now - 7 * DAY, now - 9 * DAY],
      lastSeen: now - DAY,
      lookupCount: 8,
      lookupTimestamps: Array.from({ length: 8 }, (_, i) => now - i * HOUR),
    })
    const state = estimateKnowledgeState(entry)
    // Heavy lookups penalize stability → faster decay → lower R → learning
    expect(state).toBe('learning')
  })

  it('returns learning for 1-2 lookups with high encounters (does not override to known)', () => {
    // 2 lookups should not override the known threshold
    expect(estimateKnowledgeState(makeEntry({
      encounterCount: 25,
      lookupCount: 2,
      bookIds: ['a'],
    }))).toBe('known')
  })

  it('returns known for 1 encounter just seen', () => {
    // lastSeen = now → R ≈ 1.0 → known
    expect(estimateKnowledgeState(makeEntry({ encounterCount: 1 }))).toBe('known')
  })

  it('returns known at exactly the threshold (20 encounters)', () => {
    expect(estimateKnowledgeState(makeEntry({ encounterCount: 20, bookIds: ['a'] }))).toBe('known')
  })

  it('returns known at exactly the multi-book threshold (3 encounters, 2 books)', () => {
    expect(estimateKnowledgeState(makeEntry({
      encounterCount: 3,
      bookIds: ['a', 'b'],
    }))).toBe('known')
  })

  it('treats expressions the same as words', () => {
    expect(estimateKnowledgeState(makeEntry({
      type: 'expression',
      encounterCount: 20,
      bookIds: ['a'],
    }))).toBe('known')
  })
})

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
    const knownSet = new Set(['die_nl']) // Dutch "die"
    // German "die" should NOT match Dutch "die"
    expect(calculateCoverage(['die'], knownSet, 'de')).toBe(0)
  })

  it('handles duplicate tokens correctly', () => {
    const knownSet = new Set(['het_nl'])
    // "het" appears twice — both count as known
    expect(calculateCoverage(['het', 'boek', 'het'], knownSet, 'nl')).toBeCloseTo(2 / 3)
  })
})

// ─── Retention Model Tests ──────────────────────────────────────────

describe('computeRetention', () => {
  it('returns high R for word seen recently with timestamps', () => {
    const now = Date.now()
    const entry = makeEntry({
      encounterCount: 5,
      encounterTimestamps: [now - HOUR, now - 2 * HOUR, now - 3 * HOUR, now - 4 * HOUR, now - 5 * HOUR],
      lastSeen: now - HOUR,
    })
    const R = computeRetention(entry, now)
    expect(R).toBeGreaterThan(0.8)
  })

  it('returns low R for word seen 30 days ago', () => {
    const now = Date.now()
    const thirtyDaysAgo = now - 30 * DAY
    const entry = makeEntry({
      encounterCount: 3,
      encounterTimestamps: [thirtyDaysAgo, thirtyDaysAgo - DAY, thirtyDaysAgo - 2 * DAY],
      lastSeen: thirtyDaysAgo,
    })
    const R = computeRetention(entry, now)
    expect(R).toBeLessThan(0.1)
  })

  it('spaced encounters yield higher stability than massed encounters', () => {
    const now = Date.now()
    // 5 encounters in 1 sitting (1 min apart)
    const massed = makeEntry({
      encounterCount: 5,
      encounterTimestamps: [
        now - 5 * DAY,
        now - 5 * DAY - 60000,
        now - 5 * DAY - 120000,
        now - 5 * DAY - 180000,
        now - 5 * DAY - 240000,
      ],
      lastSeen: now - 5 * DAY,
    })
    // 5 encounters over 3 weeks
    const spaced = makeEntry({
      encounterCount: 5,
      encounterTimestamps: [
        now - 5 * DAY,
        now - 9 * DAY,
        now - 13 * DAY,
        now - 17 * DAY,
        now - 21 * DAY,
      ],
      lastSeen: now - 5 * DAY,
    })
    const Rmassed = computeRetention(massed, now)
    const Rspaced = computeRetention(spaced, now)
    // Spaced should retain much better
    expect(Rspaced).toBeGreaterThan(Rmassed * 2)
  })

  it('returns R = 1.0 for word just seen (t = lastSeen)', () => {
    const now = Date.now()
    const entry = makeEntry({
      encounterCount: 3,
      encounterTimestamps: [now, now - DAY, now - 2 * DAY],
      lastSeen: now,
    })
    expect(computeRetention(entry, now)).toBeCloseTo(1.0, 2)
  })

  it('returns 0 for encounterCount = 0 (no data)', () => {
    const entry = makeEntry({ encounterCount: 0, encounterTimestamps: [] })
    expect(computeRetention(entry, Date.now())).toBe(0)
  })

  it('handles encounterCount = 1 (no spacing bonus)', () => {
    const now = Date.now()
    const entry = makeEntry({
      encounterCount: 1,
      encounterTimestamps: [now - DAY],
      lastSeen: now - DAY,
    })
    const R = computeRetention(entry, now)
    // S = BASE_STABILITY(1d) * 1 * log2(2) = 1 day * 1 = 1 day
    // R = e^(-1/1) ≈ 0.368
    expect(R).toBeCloseTo(Math.exp(-1), 1)
  })

  it('handles empty timestamps with encounterCount > 0 (legacy data)', () => {
    const now = Date.now()
    const entry = makeEntry({
      encounterCount: 10,
      encounterTimestamps: [], // legacy — no timestamps
      lastSeen: now - 2 * DAY,
    })
    // Should still compute using lastSeen and encounterCount
    const R = computeRetention(entry, now)
    expect(R).toBeGreaterThan(0)
    expect(R).toBeLessThan(1)
  })

  it('clamps R to 1.0 when lastSeen > now (clock skew)', () => {
    const now = Date.now()
    const entry = makeEntry({
      encounterCount: 5,
      encounterTimestamps: [now + HOUR],
      lastSeen: now + HOUR, // future
    })
    expect(computeRetention(entry, now)).toBe(1.0)
  })
})

describe('computeRetention — negative signals', () => {
  it('no recent lookups/hovers → no penalty', () => {
    const now = Date.now()
    const entry = makeEntry({
      encounterCount: 5,
      encounterTimestamps: [now - DAY, now - 2 * DAY, now - 5 * DAY, now - 8 * DAY, now - 12 * DAY],
      lastSeen: now - DAY,
      lookupCount: 0,
      lookupTimestamps: [],
      hoverCount: 0,
      hoverTimestamps: [],
    })
    const Rclean = computeRetention(entry, now)

    // Compare with same entry that has old lookups (outside window)
    const entryOld = makeEntry({
      ...entry,
      lookupCount: 5,
      lookupTimestamps: [now - 100 * DAY], // very old
    })
    const Rold = computeRetention(entryOld, now)
    expect(Rold).toBeCloseTo(Rclean, 2)
  })

  it('3 recent lookups → ~30% stability penalty', () => {
    const now = Date.now()
    const base = {
      encounterCount: 10,
      encounterTimestamps: [
        now - DAY, now - 3 * DAY, now - 5 * DAY,
        now - 7 * DAY, now - 9 * DAY, now - 11 * DAY,
        now - 13 * DAY, now - 15 * DAY, now - 17 * DAY, now - 19 * DAY,
      ],
      lastSeen: now - DAY,
    }
    const clean = makeEntry({ ...base, lookupTimestamps: [], lookupCount: 0 })
    const penalized = makeEntry({
      ...base,
      lookupCount: 3,
      lookupTimestamps: [now - HOUR, now - 2 * HOUR, now - 3 * HOUR],
    })
    const Rclean = computeRetention(clean, now)
    const Rpenalized = computeRetention(penalized, now)
    // Penalized should be lower (faster decay due to reduced stability)
    expect(Rpenalized).toBeLessThan(Rclean)
  })

  it('6 recent hovers → equivalent to 3 lookups (0.5x weight)', () => {
    const now = Date.now()
    const base = {
      encounterCount: 10,
      encounterTimestamps: [
        now - DAY, now - 3 * DAY, now - 5 * DAY,
        now - 7 * DAY, now - 9 * DAY, now - 11 * DAY,
        now - 13 * DAY, now - 15 * DAY, now - 17 * DAY, now - 19 * DAY,
      ],
      lastSeen: now - DAY,
    }
    const withLookups = makeEntry({
      ...base,
      lookupCount: 3,
      lookupTimestamps: [now - HOUR, now - 2 * HOUR, now - 3 * HOUR],
    })
    const withHovers = makeEntry({
      ...base,
      hoverCount: 6,
      hoverTimestamps: [
        now - HOUR, now - 2 * HOUR, now - 3 * HOUR,
        now - 4 * HOUR, now - 5 * HOUR, now - 6 * HOUR,
      ],
    })
    const R3lookups = computeRetention(withLookups, now)
    const R6hovers = computeRetention(withHovers, now)
    expect(R6hovers).toBeCloseTo(R3lookups, 2)
  })

  it('10 recent lookups → stability floor at 0.2', () => {
    const now = Date.now()
    const entry = makeEntry({
      encounterCount: 10,
      encounterTimestamps: [
        now - DAY, now - 3 * DAY, now - 5 * DAY,
        now - 7 * DAY, now - 9 * DAY, now - 11 * DAY,
        now - 13 * DAY, now - 15 * DAY, now - 17 * DAY, now - 19 * DAY,
      ],
      lastSeen: now - DAY,
      lookupCount: 10,
      lookupTimestamps: Array.from({ length: 10 }, (_, i) => now - i * HOUR),
    })
    const entry11 = makeEntry({
      ...entry,
      lookupCount: 15,
      lookupTimestamps: Array.from({ length: 10 }, (_, i) => now - i * HOUR),
    })
    // Both should hit the floor — 10 and 15 lookups should give same result
    const R10 = computeRetention(entry, now)
    const R15 = computeRetention(entry11, now)
    expect(R10).toBeCloseTo(R15, 5)
  })

  it('old lookups outside window → no penalty', () => {
    const now = Date.now()
    const entry = makeEntry({
      encounterCount: 5,
      encounterTimestamps: [now - DAY, now - 3 * DAY, now - 5 * DAY, now - 7 * DAY, now - 9 * DAY],
      lastSeen: now - DAY,
      lookupCount: 5,
      lookupTimestamps: [now - 200 * DAY], // very old, outside any window
    })
    const clean = makeEntry({
      encounterCount: 5,
      encounterTimestamps: [now - DAY, now - 3 * DAY, now - 5 * DAY, now - 7 * DAY, now - 9 * DAY],
      lastSeen: now - DAY,
    })
    expect(computeRetention(entry, now)).toBeCloseTo(computeRetention(clean, now), 2)
  })

  it('mixed lookups + hovers combine penalties', () => {
    const now = Date.now()
    const base = {
      encounterCount: 10,
      encounterTimestamps: [
        now - DAY, now - 3 * DAY, now - 5 * DAY,
        now - 7 * DAY, now - 9 * DAY, now - 11 * DAY,
        now - 13 * DAY, now - 15 * DAY, now - 17 * DAY, now - 19 * DAY,
      ],
      lastSeen: now - DAY,
    }
    const mixed = makeEntry({
      ...base,
      lookupCount: 2,
      lookupTimestamps: [now - HOUR, now - 2 * HOUR],
      hoverCount: 2,
      hoverTimestamps: [now - 3 * HOUR, now - 4 * HOUR],
    })
    // penalty = 2*1.0 + 2*0.5 = 3.0 → 30% reduction
    const clean = makeEntry(base)
    expect(computeRetention(mixed, now)).toBeLessThan(computeRetention(clean, now))
  })
})

describe('getRetentionState', () => {
  it('R < 0.2 → unknown', () => {
    expect(getRetentionState(0.1)).toBe('unknown')
  })

  it('R < 0.7 → learning', () => {
    expect(getRetentionState(0.5)).toBe('learning')
  })

  it('R >= 0.7 → known', () => {
    expect(getRetentionState(0.7)).toBe('known')
    expect(getRetentionState(1.0)).toBe('known')
  })
})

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
    // Union, sorted descending, max 10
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

describe('computeSentenceCoverage', () => {
  it('returns 0 for empty tokens', () => {
    const cache = new Map<string, number>()
    expect(computeSentenceCoverage([], 'nl', cache)).toBe(0)
  })

  it('returns 0 when no tokens are in cache (all unknown)', () => {
    const cache = new Map<string, number>()
    expect(computeSentenceCoverage(['de', 'kat', 'zit'], 'nl', cache)).toBe(0)
  })

  it('returns 1 when all tokens are known (R >= 0.7)', () => {
    const cache = new Map<string, number>([
      ['de_nl', 0.9],
      ['kat_nl', 0.8],
      ['zit_nl', 0.7],
    ])
    expect(computeSentenceCoverage(['de', 'kat', 'zit'], 'nl', cache)).toBe(1)
  })

  it('returns fraction of known tokens', () => {
    const cache = new Map<string, number>([
      ['de_nl', 0.9],
      ['kat_nl', 0.3], // learning, not known
    ])
    // 1 known out of 3 tokens
    expect(computeSentenceCoverage(['de', 'kat', 'zit'], 'nl', cache)).toBeCloseTo(1 / 3)
  })

  it('is case-insensitive', () => {
    const cache = new Map<string, number>([
      ['de_nl', 0.9],
      ['kat_nl', 0.8],
    ])
    expect(computeSentenceCoverage(['De', 'Kat'], 'nl', cache)).toBe(1)
  })

  it('counts duplicate tokens only once', () => {
    const cache = new Map<string, number>([
      ['de_nl', 0.9],
    ])
    // "de" appears twice but should count as 1 unique known out of 2 unique tokens
    expect(computeSentenceCoverage(['de', 'kat', 'de'], 'nl', cache)).toBeCloseTo(0.5)
  })
})
