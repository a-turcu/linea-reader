// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { getApiKey, setApiKey, apiKeyHeaders } from '@/lib/apiKeyClient';

describe('apiKeyClient', () => {
  beforeEach(() => localStorage.clear());

  it('returns empty string when no key stored', () => {
    expect(getApiKey()).toBe('');
  });

  it('round-trips a stored key', () => {
    setApiKey('gsk_abc');
    expect(getApiKey()).toBe('gsk_abc');
  });

  it('returns header object only when key set', () => {
    expect(apiKeyHeaders()).toEqual({});
    setApiKey('gsk_abc');
    expect(apiKeyHeaders()).toEqual({ 'x-groq-api-key': 'gsk_abc' });
  });
});