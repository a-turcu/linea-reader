import { describe, test, expect } from 'vitest';
import { parseIdiomResponse } from '../detectIdioms';

describe('parseIdiomResponse', () => {
  test('parses single idiom line', () => {
    const raw = '[3,4,5] in elk geval (collocation: in any case)';
    expect(parseIdiomResponse(raw)).toEqual([{ indices: [3, 4, 5] }]);
  });

  test('parses multiple idioms', () => {
    const raw = '[3,4,5] in elk geval (collocation: in any case)\n[6,7,8] op het nippertje (idiom: in the nick of time)';
    expect(parseIdiomResponse(raw)).toEqual([
      { indices: [3, 4, 5] },
      { indices: [6, 7, 8] },
    ]);
  });

  test('returns empty for NONE', () => {
    expect(parseIdiomResponse('NONE')).toEqual([]);
    expect(parseIdiomResponse('  none  ')).toEqual([]);
  });

  test('returns empty for empty input', () => {
    expect(parseIdiomResponse('')).toEqual([]);
  });

  test('skips non-matching lines', () => {
    const raw = 'Some preamble\n[1,4] bel...op (separable verb: opbellen)\nDone!';
    expect(parseIdiomResponse(raw)).toEqual([{ indices: [1, 4] }]);
  });

  test('skips single-word detections', () => {
    const raw = '[3] alleen (not an idiom)';
    expect(parseIdiomResponse(raw)).toEqual([]);
  });
});
