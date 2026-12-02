import { describe, it, expect } from 'vitest';
import { buildTokens, splitSentences, selectionForToken, type WordToken } from '@/lib/tokens';
import type { GroupResponse } from '@/types/group';

describe('splitSentences', () => {
  it('splits on terminal punctuation keeping trailing whitespace', () => {
    expect(splitSentences('Hij liep. Zij lachte! Waarom?')).toEqual(['Hij liep. ', 'Zij lachte! ', 'Waarom?']);
  });
  it('returns the whole text when there is no terminal punctuation', () => {
    expect(splitSentences('geen punt')).toEqual(['geen punt']);
  });
});

describe('selectionForToken', () => {
  const word = (o: Partial<WordToken>): WordToken => ({ kind: 'word', text: 'Huis', wordIndex: 0, ...o });
  it('uses lowercased surface for plain words', () => {
    expect(selectionForToken(word({}))).toEqual({ cacheKey: 'w:huis', surface: 'Huis', lemma: 'huis' });
  });
  it('uses group surface and lemma for grouped words', () => {
    const t = word({ groupKey: '0:0:g1', groupSurface: 'Stond Op', groupLemma: 'opstaan' });
    expect(selectionForToken(t)).toEqual({ cacheKey: 'g:opstaan:stond op', surface: 'Stond Op', lemma: 'opstaan' });
  });
});

describe('buildTokens', () => {
  it('produces word and other tokens covering the full text', () => {
    const g: GroupResponse = {
      tokens: [
        { text: 'Hij', start: 0, end: 3, groupId: null, pos: 'PRON' },
        { text: 'liep', start: 4, end: 8, groupId: null, pos: 'VERB' },
        { text: '.', start: 8, end: 9, groupId: null, pos: 'PUNCT' },
      ],
      groups: [],
    } as unknown as GroupResponse;
    const toks = buildTokens('Hij liep.', g, '0:0');
    expect(toks.map(t => t.text).join('')).toBe('Hij liep.');
    expect(toks.filter(t => t.kind === 'word')).toHaveLength(2);
  });
});
