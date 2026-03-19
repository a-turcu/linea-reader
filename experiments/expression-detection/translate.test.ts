import { describe, test, expect } from 'vitest';
import { parseTranslationResponse } from './translate';

describe('parseTranslationResponse', () => {
  test('parses numbered pipe-delimited line', () => {
    const raw = '1. "Wel neen!" zei de heer Witse. ||| "Well no!" said Mr. Witse.';
    const result = parseTranslationResponse(raw);
    expect(result).toEqual([{
      original: '"Wel neen!" zei de heer Witse.',
      translation: '"Well no!" said Mr. Witse.',
    }]);
  });

  test('parses unnumbered line', () => {
    const raw = 'Hij liep naar huis. ||| He walked home.';
    const result = parseTranslationResponse(raw);
    expect(result).toEqual([{
      original: 'Hij liep naar huis.',
      translation: 'He walked home.',
    }]);
  });

  test('returns empty for empty input', () => {
    expect(parseTranslationResponse('')).toEqual([]);
  });

  test('skips non-matching lines', () => {
    const raw = 'Some preamble\n1. Bonjour ||| Hello\nsome footer';
    const result = parseTranslationResponse(raw);
    expect(result).toEqual([{ original: 'Bonjour', translation: 'Hello' }]);
  });
});
