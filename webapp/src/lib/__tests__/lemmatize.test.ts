import { describe, it, expect } from 'vitest';

import { lemmatize } from '../lemmatize';

describe('lemmatize', () => {
  it('returns lemma from bundled dict when found', async () => {
    const result = await lemmatize('liep', 'nl');
    expect(result).toBe('lopen');
  });

  it('returns lowercased original word when not found', async () => {
    const result = await lemmatize('xyzzy', 'nl');
    expect(result).toBe('xyzzy');
  });

  it('lowercases input before lookup', async () => {
    const result = await lemmatize('Liep', 'nl');
    expect(result).toBe('lopen');
  });

  it('handles unknown languages as lowercased passthrough', async () => {
    const result = await lemmatize('liep', 'xx');
    expect(result).toBe('liep');
  });

  it('looks up per-language dicts', async () => {
    const result = await lemmatize('andava', 'it');
    expect(result).toBe('andare');
  });
});