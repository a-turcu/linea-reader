import { describe, it, expect } from 'vitest';
import { truncateContext } from '../vocabularyUtils';

describe('truncateContext', () => {
  it('returns full sentence if 10 words or fewer', () => {
    const sentence = 'The cat runs fast.';
    expect(truncateContext(sentence, 'runs')).toBe('The cat runs fast.');
  });

  it('returns sentence as-is if target word not found', () => {
    const sentence = 'Der Junge läuft schnell nach Hause und trinkt Wasser und isst Brot.';
    expect(truncateContext(sentence, 'springt')).toBe(sentence);
  });

  it('truncates to 5 words before, target, 5 after', () => {
    const sentence = 'Der alte Mann geht jeden Morgen im Park spazieren und liest dann die Zeitung.';
    const result = truncateContext(sentence, 'spazieren');
    const words = result.split(/\s+/);
    expect(words.length).toBeLessThanOrEqual(12);
    expect(result).toContain('spazieren');
  });

  it('returns up to 5 predecessors if near start', () => {
    const sentence = 'Spazieren im Park ist sehr schön und entspannend für die ganze Familie.';
    const result = truncateContext(sentence, 'Spazieren');
    expect(result).toContain('Spazieren');
    expect(result.startsWith('Spazieren')).toBe(true);
  });

  it('returns up to 5 successors if near end', () => {
    const sentence = 'Die ganze Familie geht am Wochenende gerne zusammen im Park spazieren.';
    const result = truncateContext(sentence, 'spazieren');
    expect(result).toContain('spazieren');
  });

  it('adds ellipsis when truncated on both sides', () => {
    const sentence = 'Dies ist ein wirklich sehr langer Satz der mehr als zehn Wörter enthält und getestet werden muss.';
    const result = truncateContext(sentence, 'Satz');
    expect(result.startsWith('…')).toBe(true);
    expect(result.endsWith('…')).toBe(true);
    expect(result).toContain('Satz');
  });

  it('matches target case-insensitively', () => {
    const sentence = 'Der Junge LÄUFT sehr schnell.';
    expect(truncateContext(sentence, 'läuft')).toContain('LÄUFT');
  });

  it('handles empty sentence', () => {
    expect(truncateContext('', 'word')).toBe('');
  });

  it('handles empty target word', () => {
    const sentence = 'Der Junge läuft.';
    expect(truncateContext(sentence, '')).toBe(sentence);
  });
});
