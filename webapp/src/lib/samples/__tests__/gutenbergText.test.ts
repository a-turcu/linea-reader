import { describe, it, expect } from 'vitest';
import { cleanGutenbergText, takeExcerpt } from '@/lib/samples/gutenbergText';

const RAW = [
  'Title: Test',
  '*** START OF THE PROJECT GUTENBERG EBOOK TEST ***',
  '',
  '                 TITLE PAGE',
  '',
  'Table des matières',
  'I DANS LEQUEL',
  '',
  'I.',
  '',
  'Als Gregor eines Morgens aus unruhigen',
  'Träumen erwachte, fand er _sich_ verwandelt.',
  '',
  '',
  '   [Illustrazione: una vocina.]',
  '',
  'De Ontvangst.',
  '',
  '— C\'era una volta....',
  '',
  'Er lag auf dem Rücken.',
  '*** END OF THE PROJECT GUTENBERG EBOOK TEST ***',
  'License text',
].join('\n');

describe('cleanGutenbergText', () => {
  const paras = cleanGutenbergText(RAW, 'Als Gregor');

  it('starts at the start marker and stops at the END marker', () => {
    expect(paras[0]).toBe('Als Gregor eines Morgens aus unruhigen Träumen erwachte, fand er sich verwandelt.');
    expect(paras.at(-1)).toBe('Er lag auf dem Rücken.');
  });
  it('unwraps hard wraps and strips _italic_ markers', () => {
    expect(paras[0]).not.toContain('\n');
    expect(paras[0]).not.toContain('_');
  });
  it('drops illustrations and short heading-only lines but keeps dialogue', () => {
    expect(paras).toEqual([
      'Als Gregor eines Morgens aus unruhigen Träumen erwachte, fand er sich verwandelt.',
      "— C'era una volta....",
      'Er lag auf dem Rücken.',
    ]);
  });
  it('throws when the start marker is missing', () => {
    expect(() => cleanGutenbergText(RAW, 'nope')).toThrow(/start marker/i);
  });
});

describe('takeExcerpt', () => {
  it('takes whole paragraphs until the word target is reached', () => {
    const paras = ['a b c', 'd e f', 'g h i', 'j k l'];
    expect(takeExcerpt(paras, 5)).toEqual(['a b c', 'd e f']);
  });
  it('returns everything when the text is shorter than the target', () => {
    expect(takeExcerpt(['a b'], 100)).toEqual(['a b']);
  });
});
