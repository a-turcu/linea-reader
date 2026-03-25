import { describe, it, expect } from 'vitest'
import {
  estimateKnowledgeState,
  getOpacity,
  calculateCoverage,
} from '../vocabularyUtils'
import type { VocabEntry } from '@/types/vocabulary'

function makeEntry(overrides: Partial<VocabEntry> = {}): VocabEntry {
  return {
    surfaceForm: 'test',
    language: 'nl',
    type: 'word',
    encounterCount: 0,
    lookupCount: 0,
    bookIds: [],
    firstSeen: Date.now(),
    lastSeen: Date.now(),
    ...overrides,
  }
}

describe('estimateKnowledgeState', () => {
  it('returns unknown for zero encounters', () => {
    expect(estimateKnowledgeState(makeEntry())).toBe('unknown')
  })

  it('returns learning for low encounter count', () => {
    expect(estimateKnowledgeState(makeEntry({ encounterCount: 5 }))).toBe('learning')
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

  it('does NOT return known for 3 encounters in only 1 book', () => {
    expect(estimateKnowledgeState(makeEntry({
      encounterCount: 3,
      bookIds: ['a'],
    }))).toBe('learning')
  })

  it('returns learning when lookupCount >= 3 regardless of encounter count', () => {
    // Even with 50 encounters, 3+ lookups means the word is still being looked up
    expect(estimateKnowledgeState(makeEntry({
      encounterCount: 50,
      lookupCount: 3,
      bookIds: ['a', 'b', 'c'],
    }))).toBe('learning')
  })

  it('returns learning for 1-2 lookups with high encounters (does not override to known)', () => {
    // 2 lookups should not override the known threshold
    expect(estimateKnowledgeState(makeEntry({
      encounterCount: 25,
      lookupCount: 2,
      bookIds: ['a'],
    }))).toBe('known')
  })

  it('returns learning for 1 encounter', () => {
    expect(estimateKnowledgeState(makeEntry({ encounterCount: 1 }))).toBe('learning')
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

describe('getOpacity', () => {
  it('returns 1.0 for unknown words', () => {
    expect(getOpacity('unknown')).toBe(1.0)
  })

  it('returns 0.75 for learning words', () => {
    expect(getOpacity('learning')).toBe(0.75)
  })

  it('returns 0.5 for known words', () => {
    expect(getOpacity('known')).toBe(0.5)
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
