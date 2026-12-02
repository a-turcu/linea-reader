import { describe, it, expect } from 'vitest';
import { SAMPLE_SOURCES, sampleBookId, isSampleBookId, sampleLangFromId } from '@/lib/samples/config';

describe('sample config', () => {
  it('maps ids both ways', () => {
    expect(sampleBookId('nl')).toBe('sample-nl');
    expect(isSampleBookId('sample-de')).toBe(true);
    expect(isSampleBookId('abc')).toBe(false);
    expect(sampleLangFromId('sample-fr')).toBe('fr');
    expect(sampleLangFromId('sample-xx')).toBeNull();
  });
  it('has one source per supported language', () => {
    expect(SAMPLE_SOURCES.map(s => s.lang).sort()).toEqual(['de', 'es', 'fr', 'it', 'nl']);
  });
});
