import { describe, it, expect } from 'vitest'
import {
  getHighlightIntensity,
  getHighlightClass,
  convertSimAlignToGroups,
  checkConsecutive,
  normalizeQuotes,
  extractPunctuation,
} from '../alignmentUtils'
import type { RawAlignment } from '@/types/translation'

describe('getHighlightIntensity', () => {
  it('returns strong for confident alignments', () => {
    expect(getHighlightIntensity(true)).toBe('strong')
  })

  it('returns weak for uncertain alignments', () => {
    expect(getHighlightIntensity(false)).toBe('weak')
  })
})

describe('getHighlightClass', () => {
  it('returns purple classes for strong', () => {
    expect(getHighlightClass('strong')).toContain('purple')
  })

  it('returns yellow classes for weak', () => {
    expect(getHighlightClass('weak')).toContain('yellow')
  })

  it('returns empty string for none', () => {
    expect(getHighlightClass('none')).toBe('')
  })
})

describe('checkConsecutive', () => {
  it('returns true for consecutive indices', () => {
    expect(checkConsecutive([0, 1, 2, 3])).toBe(true)
  })

  it('returns true for single index', () => {
    expect(checkConsecutive([5])).toBe(true)
  })

  it('returns true for empty array', () => {
    expect(checkConsecutive([])).toBe(true)
  })

  it('returns false for non-consecutive', () => {
    expect(checkConsecutive([0, 1, 3])).toBe(false)
  })
})

describe('normalizeQuotes', () => {
  it('normalizes curly single quotes to straight', () => {
    expect(normalizeQuotes('\u2018hello\u2019')).toBe("'hello'")
  })

  it('normalizes curly double quotes to straight', () => {
    expect(normalizeQuotes('\u201Chello\u201D')).toBe('"hello"')
  })

  it('leaves ASCII quotes unchanged', () => {
    expect(normalizeQuotes("'hello'")).toBe("'hello'")
  })

  it('normalizes double prime and CJK quotes to ASCII double quote', () => {
    // \u2033 double prime, \u2036 reversed double prime
    // \u301D reversed double prime quotation mark, \u301E double prime quotation mark
    expect(normalizeQuotes('\u2033hello\u2036')).toBe('"hello"')
    expect(normalizeQuotes('\u301Dhello\u301E')).toBe('"hello"')
  })
})

describe('convertSimAlignToGroups', () => {
  it('creates one group per aligned source word', () => {
    const alignment: RawAlignment = {
      fwd: [[0, 0], [1, 1], [2, 2]],
      primary: [[0, 0], [1, 1], [2, 2]],
      graded: [
        { src: 0, tgt: 0, score: 0.9, gap: 0.3, confident: true },
        { src: 1, tgt: 1, score: 0.8, gap: 0.2, confident: true },
        { src: 2, tgt: 2, score: 0.7, gap: 0.1, confident: true },
      ],
    }
    const groups = convertSimAlignToGroups(
      alignment,
      ['Ik', 'eet', 'brood'],
      ['I', 'eat', 'bread']
    )
    expect(groups[0]).toBeDefined()
    expect(groups[1]).toBeDefined()
    expect(groups[2]).toBeDefined()
    expect(groups[0].sourceWords).toEqual([0])
    expect(groups[0].targetWords).toEqual([0])
  })

  it('handles empty alignments', () => {
    const alignment: RawAlignment = { fwd: [], primary: [] }
    const groups = convertSimAlignToGroups(alignment, ['hello'], ['hallo'])
    expect(groups.filter(Boolean)).toHaveLength(0)
  })

  it('falls back to fwd when primary misses a source word', () => {
    const alignment: RawAlignment = {
      fwd: [[0, 0], [1, 1]],
      primary: [[0, 0]],
    }
    const groups = convertSimAlignToGroups(
      alignment,
      ['Ik', 'eet'],
      ['I', 'eat']
    )
    expect(groups[0]).toBeDefined()
    expect(groups[1]).toBeDefined()
    expect(groups[1].targetWords).toEqual([1])
  })
})

describe('extractPunctuation', () => {
  it('extracts punctuation after tokens', () => {
    const result = extractPunctuation('Hello, world!', ['Hello', 'world'])
    expect(result.afterTokens).toContainEqual({ afterTokenIndex: 0, punct: ',' })
    expect(result.afterTokens).toContainEqual({ afterTokenIndex: 1, punct: '!' })
  })

  it('extracts punctuation before first token', () => {
    const result = extractPunctuation('(Hello)', ['Hello'])
    expect(result.beforeFirst).toBe('(')
  })

  it('handles opening punctuation before next token', () => {
    const result = extractPunctuation('said (hello)', ['said', 'hello'])
    expect(result.beforeTokens).toContainEqual({ beforeTokenIndex: 1, punct: '(' })
  })

  it('handles empty tokens', () => {
    const result = extractPunctuation('hello', [])
    expect(result.beforeFirst).toBe('')
    expect(result.afterTokens).toHaveLength(0)
  })
})
