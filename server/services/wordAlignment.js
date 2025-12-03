/**
 * Word Alignment Algorithm
 *
 * Current implementation: Simple length-based matching
 * This is a baseline approach to be improved later.
 *
 * Known limitations:
 * - Ignores word order completely
 * - Fails when length distribution differs significantly
 * - No handling of articles, conjunctions, or idioms
 */

/**
 * Splits text into word tokens, filtering out punctuation and empty strings
 *
 * @param {string} text - Text to tokenize
 * @returns {Array<string>} - Array of word tokens
 */
function tokenize(text) {
  // Split by whitespace and remove punctuation
  return text
    .toLowerCase()
    .replace(/[.,!?;:()"""'']/g, '') // Remove common punctuation
    .split(/\s+/)                    // Split by whitespace
    .filter(word => word.length > 0); // Remove empty strings
}

/**
 * Aligns Dutch words with English translations using length-based matching
 *
 * Algorithm:
 * 1. Tokenize both original and translated text
 * 2. Sort both arrays by word length (descending)
 * 3. Pair words at matching indices
 * 4. Return aligned word pairs
 *
 * @param {string} originalText - Original Dutch text
 * @param {string} translatedText - Translated English text
 * @returns {Array<Object>} - Array of {original, translation} pairs
 */
function alignByLength(originalText, translatedText) {
  const originalWords = tokenize(originalText);
  const translatedWords = tokenize(translatedText);

  // Sort both arrays by word length (descending)
  const sortedOriginal = [...originalWords].sort((a, b) => b.length - a.length);
  const sortedTranslated = [...translatedWords].sort((a, b) => b.length - a.length);

  // Create alignment pairs
  const aligned = [];
  const maxLength = Math.max(originalWords.length, translatedWords.length);

  for (let i = 0; i < maxLength; i++) {
    const originalWord = sortedOriginal[i] || '—'; // Use em dash for missing words
    const translatedWord = sortedTranslated[i] || '—';

    aligned.push({
      original: originalWord,
      translation: translatedWord
    });
  }

  return aligned;
}

module.exports = {
  alignByLength,
  tokenize // Export for testing
};
