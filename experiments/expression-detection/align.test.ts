import { describe, test, expect } from 'vitest';
import { parseAlignmentResponse } from './align';

describe('parseAlignmentResponse', () => {
  test('parses single target alignments', () => {
    const raw = '0 -> 0\n1 -> 2\n2 -> 3';
    const result = parseAlignmentResponse(raw, 3, 4);
    expect(result).toEqual([[0, 0], [1, 2], [2, 3]]);
  });

  test('parses multi-target alignments', () => {
    const raw = '0 -> 0\n1 -> 1, 2, 3';
    const result = parseAlignmentResponse(raw, 2, 4);
    expect(result).toEqual([[0, 0], [1, 1], [1, 2], [1, 3]]);
  });

  test('filters out-of-range indices', () => {
    const raw = '0 -> 0\n5 -> 1\n1 -> 10';
    const result = parseAlignmentResponse(raw, 3, 5);
    expect(result).toEqual([[0, 0]]);
  });

  test('skips non-matching lines', () => {
    const raw = 'Here are the alignments:\n0 -> 0\nDone!';
    const result = parseAlignmentResponse(raw, 2, 2);
    expect(result).toEqual([[0, 0]]);
  });

  test('returns empty for empty input', () => {
    expect(parseAlignmentResponse('', 3, 3)).toEqual([]);
  });
});
