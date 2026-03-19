import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockHget } = vi.hoisted(() => ({
  mockHget: vi.fn(),
}));

vi.mock('@upstash/redis', () => ({
  Redis: class {
    hget = mockHget;
  },
}));

import { lemmatize } from '../lemmatize';

describe('lemmatize', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns lemma from Redis when found', async () => {
    mockHget.mockResolvedValue('lopen');
    const result = await lemmatize('liep', 'nl');
    expect(result).toBe('lopen');
    expect(mockHget).toHaveBeenCalledWith('lemma:nl', 'liep');
  });

  it('returns lowercased original word when not found in Redis', async () => {
    mockHget.mockResolvedValue(null);
    const result = await lemmatize('xyzzy', 'nl');
    expect(result).toBe('xyzzy');
  });

  it('lowercases input before lookup', async () => {
    mockHget.mockResolvedValue('lopen');
    await lemmatize('Liep', 'nl');
    expect(mockHget).toHaveBeenCalledWith('lemma:nl', 'liep');
  });

  it('returns lowercased original on Redis error', async () => {
    mockHget.mockRejectedValue(new Error('connection failed'));
    const result = await lemmatize('liep', 'nl');
    expect(result).toBe('liep');
  });
});
