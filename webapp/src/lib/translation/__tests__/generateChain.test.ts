import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock fetch globally
let mockFetch: ReturnType<typeof vi.fn>;
beforeEach(() => {
  mockFetch = vi.fn();
  global.fetch = mockFetch as typeof fetch;
});
afterEach(() => {
  vi.restoreAllMocks();
});

// Import after mocking
import { validateChain, userPrompt } from '../generateChain';

describe('userPrompt', () => {
  it('includes construction field when provided', () => {
    const result = userPrompt('ontmoeten', 'Hij had haar ontmoet.', undefined, 'had ontmoet');
    expect(result).toContain('Construction: had ontmoet');
  });

  it('does not include construction when not provided', () => {
    const result = userPrompt('lezen', 'Hij leest een boek.');
    expect(result).not.toContain('Construction:');
  });
});

describe('validateChain with groupType', () => {
  it('waives headword check for reflexive groups', () => {
    const chain = {
      lemma: 'herinneren',
      pos: 'v.',
      definition: 'Iets wat je in je geheugen opslaat',
      example: 'Het was een dag om te onthouden',
      clozeEn: 'It was a day to ___.',
      l1: 'remember',
    };
    // Without groupType, should fail (example doesn't contain "herinneren")
    const violationsWithout = validateChain(chain, 'herinneren');
    expect(violationsWithout.some(v => v.includes('headword'))).toBe(true);

    // With reflexive groupType, should pass (waived)
    const violationsWith = validateChain(chain, 'herinneren', { groupType: 'reflexive' });
    expect(violationsWith.some(v => v.includes('headword'))).toBe(false);
  });

  it('still validates headword for non-reflexive groups', () => {
    const chain = {
      lemma: 'lezen',
      pos: 'v.',
      definition: 'Iets met je ogen doen',
      example: 'Het boek was interessant',
      clozeEn: 'The ___ was interesting',
      l1: 'book',
    };
    const violations = validateChain(chain, 'lezen', { groupType: 'perfect' });
    expect(violations.some(v => v.includes('headword'))).toBe(true);
  });

  it('passes when example contains headword stem', () => {
    const chain = {
      lemma: 'lezen',
      pos: 'v.',
      definition: 'Iets met je ogen doen',
      example: 'Hij leest elke dag een boek',
      clozeEn: 'He ___ every day',
      l1: 'reads',
    };
    const violations = validateChain(chain, 'lezen', { groupType: 'reflexive' });
    expect(violations.some(v => v.includes('headword'))).toBe(false);
  });
});