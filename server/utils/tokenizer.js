/**
 * Tokenizer Utility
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
  const tokens = sentence
    .match(/\b[\w']+\b/g) || [];

  return tokens;
}

module.exports = {
  tokenize
};
