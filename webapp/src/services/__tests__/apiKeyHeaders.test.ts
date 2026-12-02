import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/apiKeyClient', () => ({ apiKeyHeaders: () => ({ 'x-groq-api-key': 'gsk_test' }) }));

import { fetchDefinition } from '@/services/definitionService';
import { translateParagraph } from '@/services/translationService';

const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async () => new Response(JSON.stringify({})));
beforeEach(() => { fetchMock.mockClear(); vi.stubGlobal('fetch', fetchMock); });

describe('client services send the Groq key', () => {
  it('fetchDefinition', async () => {
    await fetchDefinition({} as never);
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect((init.headers as Record<string, string>)['x-groq-api-key']).toBe('gsk_test');
  });

  it('translateParagraph', async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ sentences: [] })));
    await translateParagraph('Hallo.', 'nl', 'en');
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect((init.headers as Record<string, string>)['x-groq-api-key']).toBe('gsk_test');
  });
});
