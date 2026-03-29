import { describe, it, expect, test } from 'vitest'
import {
  getHighlightIntensity,
  getHighlightClass,
  convertSimAlignToGroups,
  checkConsecutive,
  normalizeQuotes,
  extractPunctuation,
  mergeIdiomGroups,
} from '../alignmentUtils'
import type { RawAlignment, AlignmentGroup } from '@/types/translation'

describe('getHighlightIntensity', () => {
  it('returns strong for confident alignments', () => {
    expect(getHighlightIntensity(true)).toBe('strong')
  })

  it('returns weak for uncertain alignments', () => {
    expect(getHighlightIntensity(false)).toBe('weak')
  })
})

describe('getHighlightClass', () => {
  it('returns primary classes for strong', () => {
    expect(getHighlightClass('strong')).toContain('bg-primary/25')
  })

  it('returns lighter primary classes for weak', () => {
    expect(getHighlightClass('weak')).toContain('bg-primary/15')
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

function makeGroup(srcIdx: number, targetWords: number[], groupId: number): AlignmentGroup {
  return {
    sourceWords: [srcIdx],
    targetWords,
    groupId,
    pairInfo: new Map([
      [`${srcIdx}-${targetWords[0]}`, { score: 0.9, gap: 0.1, confident: true }],
    ]),
  };
}

describe('mergeIdiomGroups', () => {
  test('merges two source words into one idiom group', () => {
    const groups: AlignmentGroup[] = [];
    groups[1] = makeGroup(1, [2], 0);
    groups[4] = makeGroup(4, [5], 1);

    const result = mergeIdiomGroups(groups, [{ indices: [1, 4] }]);

    expect(result[1]).toBe(result[4]); // Same object reference
    expect(result[1].sourceWords).toEqual([1, 4]);
    expect(result[1].targetWords).toEqual([2, 5]);
    expect(result[1].isIdiom).toBe(true);
  });

  test('handles idiom word with no alignment group', () => {
    const groups: AlignmentGroup[] = [];
    groups[1] = makeGroup(1, [2], 0);
    // groups[4] is undefined (no alignment)

    const result = mergeIdiomGroups(groups, [{ indices: [1, 4] }]);

    expect(result[1]).toBe(result[4]);
    expect(result[1].sourceWords).toEqual([1, 4]);
    expect(result[1].targetWords).toEqual([2]); // Only from groups[1]
    expect(result[1].isIdiom).toBe(true);
  });

  test('returns groups unchanged when no idioms', () => {
    const groups: AlignmentGroup[] = [];
    groups[0] = makeGroup(0, [0], 0);
    groups[1] = makeGroup(1, [1], 1);

    const result = mergeIdiomGroups(groups, []);

    expect(result[0]).toBe(groups[0]); // Same reference (untouched)
    expect(result[1]).toBe(groups[1]);
  });

  test('merges pairInfo from constituent groups', () => {
    const groups: AlignmentGroup[] = [];
    groups[1] = makeGroup(1, [2], 0);
    groups[4] = makeGroup(4, [5], 1);

    const result = mergeIdiomGroups(groups, [{ indices: [1, 4] }]);

    expect(result[1].pairInfo?.has('1-2')).toBe(true);
    expect(result[1].pairInfo?.has('4-5')).toBe(true);
  });

  test('handles overlapping idioms by merging into one group', () => {
    const groups: AlignmentGroup[] = [];
    groups[1] = makeGroup(1, [2], 0);
    groups[2] = makeGroup(2, [3], 1);
    groups[3] = makeGroup(3, [4], 2);

    const result = mergeIdiomGroups(groups, [
      { indices: [1, 2] },
      { indices: [2, 3] },
    ]);

    expect(result[1]).toBe(result[2]);
    expect(result[2]).toBe(result[3]);
    expect(result[1].sourceWords).toEqual([1, 2, 3]);
    expect(result[1].targetWords).toEqual([2, 3, 4]);
    expect(result[1].isIdiom).toBe(true);
  });

  test('deduplicates target words in merged group', () => {
    const groups: AlignmentGroup[] = [];
    groups[1] = makeGroup(1, [5, 6], 0);
    groups[4] = makeGroup(4, [5, 7], 1); // shares target 5

    const result = mergeIdiomGroups(groups, [{ indices: [1, 4] }]);

    expect(result[1].targetWords).toEqual([5, 6, 7]); // deduplicated, sorted
  });
});
