/**
 * Tokenizer Utility for Browser
 *
 * Splits sentences into individual words (tokens) for translation.
 * Removes punctuation and returns clean tokens for word-by-word translation.
 */

/**
 * Tokenizes a sentence into individual words
 *
 * @param {string} sentence - The sentence to tokenize
 * @returns {string[]} - Array of tokens (words without punctuation)
 *
 * @example
 * tokenize("Ik wil een boterham eten.")
 * // Returns: ["Ik", "wil", "een", "boterham", "eten"]
 */
function tokenize(sentence) {
  if (!sentence || typeof sentence !== 'string') {
    return [];
  }

  // Remove punctuation and split by whitespace
  // Use Unicode property escapes: \p{L} = any letter, \p{N} = any number
  // Include hyphens and apostrophes for compound words (much-moved, don't)
  // This properly handles accented characters (é, ë, ï, ö, ü, etc.)
  const tokens = sentence
    .match(/[\p{L}\p{N}'-]+/gu) || [];

  // Debug: Log tokens with special characters
  tokens.forEach((token, idx) => {
    if (/[^\x00-\x7F]/.test(token)) {
      console.log(`Token ${idx}: "${token}" (${token.length} chars, codes: ${[...token].map(c => c.charCodeAt(0)).join(', ')})`);
    }
  });

  return tokens;
}
