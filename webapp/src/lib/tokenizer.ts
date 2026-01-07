/**
 * Unicode-aware word tokenization
 * Ported from extension/utils/tokenizer.js
 */

/**
 * Tokenize text into words using Unicode-aware regex
 * Matches letters, numbers, hyphens, and apostrophes
 */
export function tokenize(text: string): string[] {
  // Unicode-aware pattern: letters, numbers, hyphens, apostrophes
  const tokens = text.match(/[\p{L}\p{N}'-]+/gu) || [];
  return tokens;
}

/**
 * Simple split by whitespace (preserves punctuation attached to words)
 */
export function splitWords(text: string): string[] {
  return text.split(/\s+/).filter(w => w.length > 0);
}
