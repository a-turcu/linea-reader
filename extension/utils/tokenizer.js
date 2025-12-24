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
  // This regex matches word characters (letters, numbers, apostrophes within words)
  // Use 'u' flag for Unicode support (é, ë, ï, ö, ü, etc.)
  const tokens = sentence
    .match(/\b[\w']+\b/gu) || [];

  // Debug: Log tokens with special characters
  tokens.forEach((token, idx) => {
    if (/[^\x00-\x7F]/.test(token)) {
      console.log(`Token ${idx}: "${token}" (${token.length} chars, codes: ${[...token].map(c => c.charCodeAt(0)).join(', ')})`);
    }
  });

  return tokens;
}
