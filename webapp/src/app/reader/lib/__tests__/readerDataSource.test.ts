import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/samples/sampleBooks', () => ({
  loadSampleBundle: vi.fn(async () => ({
    groupings: { '0:0': { tokens: [], groups: [] } },
    chains: { '0:0:w:huis': { lemma: 'huis', l1: 'house' } },
  })),
}));
vi.mock('@/lib/apiKeyClient', () => ({ apiKeyHeaders: () => ({ 'x-groq-api-key': 'gsk_test' }) }));

import { getGrouping, getChain, SAMPLE_MISSING } from '../readerDataSource';

const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async () => new Response(JSON.stringify({ ok: true })));
beforeEach(() => { fetchMock.mockClear(); vi.stubGlobal('fetch', fetchMock); });

const sample = { id: 'sample-nl', sourceLanguage: 'nl' };
const user = { id: 'u1', sourceLanguage: 'nl' };
const chainArgs = { key: '0:0', cacheKey: 'w:huis', lemma: 'huis', surface: 'Huis', sentence: 'Het huis.', model: 'm' };

describe('readerDataSource', () => {
  it('serves sample groupings and chains from the bundle without fetching APIs', async () => {
    expect(await getGrouping(sample, '0:0', 'Het huis.')).toEqual({ tokens: [], groups: [] });
    expect(await getChain(sample, chainArgs)).toMatchObject({ l1: 'house' });
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('rejects with SAMPLE_MISSING for chains not in the bundle', async () => {
    await expect(getChain(sample, { ...chainArgs, cacheKey: 'w:x' })).rejects.toThrow(SAMPLE_MISSING);
  });
  it('calls the APIs for user books and sends the Groq key on chain calls', async () => {
    await getGrouping(user, '0:0', 'Het huis.');
    await getChain(user, chainArgs);
    expect(fetchMock.mock.calls.map(c => c[0])).toEqual(['/api/group', '/api/chain']);
    const chainInit = fetchMock.mock.calls[1][1] as RequestInit;
    expect((chainInit.headers as Record<string, string>)['x-groq-api-key']).toBe('gsk_test');
    expect(JSON.parse(chainInit.body as string)).toEqual({
      word: 'huis', sentence: 'Het huis.', sourceLang: 'nl', construction: 'Huis', model: 'm',
    });
  });
});
