/**
 * LLM Alignment Parser
 * Converts LLM-based alignments to color-coded word groups
 *
 * Input format:
 * {
 *   "original_word_1": "translated phrase",
 *   "original_word_2": "translated phrase",  // same value = same group
 *   "original_word_3": "another phrase",
 *   "word_with_no_match": null
 * }
 */

// Color palette for alignment groups (same as Azure parser)
const LLM_HIGHLIGHT_COLORS = [
  '#FFE5B4', // Peach
  '#B4E5FF', // Light Blue
  '#C7FFB4', // Light Green
  '#FFB4E5', // Light Pink
  '#E5B4FF', // Light Purple
  '#B4FFE5', // Mint
  '#FFD4B4', // Coral
  '#D4B4FF'  // Lavender
];

/**
 * Main function: Parse LLM alignment object to word-level groups
 *
 * @param {string} sourceText - Original source text
 * @param {string} targetText - Translated target text
 * @param {Object} alignments - LLM alignment object {originalWord: "translation"}
 * @returns {Array} - Array of alignment groups with sourceWords, targetWords, and color
 *
 * Example:
 * Input:
 *   sourceText: "Ik kom morgen terug"
 *   targetText: "I'll come back tomorrow"
 *   alignments: { "Ik": "I'll", "kom": "come back", "morgen": "tomorrow", "terug": "come back" }
 *
 * Output: [
 *   { sourceWords: [0], targetWords: [0], color: '#FFE5B4' },       // Ik → I'll
 *   { sourceWords: [1, 3], targetWords: [1, 2], color: '#B4E5FF' }, // kom, terug → come back
 *   { sourceWords: [2], targetWords: [3], color: '#C7FFB4' }        // morgen → tomorrow
 * ]
 */
function parseLLMAlignmentToWordLevel(sourceText, targetText, alignments) {
  if (!alignments || !sourceText || !targetText) {
    console.warn('Missing alignment data, returning empty array');
    return [];
  }

  try {
    console.log('=== LLM ALIGNMENT PARSING ===');
    console.log('Source text:', sourceText);
    console.log('Target text:', targetText);
    console.log('Alignments:', alignments);

    // 1. Tokenize both sentences
    const sourceTokens = tokenize(sourceText);
    const targetTokens = tokenize(targetText);

    console.log('Source tokens:', sourceTokens);
    console.log('Target tokens:', targetTokens);

    if (sourceTokens.length === 0 || targetTokens.length === 0) {
      console.warn('Tokenization failed, returning empty array');
      return [];
    }

    // 2. Normalize alignment keys to match tokenized words
    const normalizedAlignments = {};
    for (const [key, value] of Object.entries(alignments)) {
      // Remove position markers (_1, _2, etc.) for matching
      const baseKey = key.replace(/_\d+$/, '');
      const normalizedKey = normalizeLLMWord(baseKey);

      // Keep track of which instance this is
      const instanceMatch = key.match(/_(\d+)$/);
      const instanceNum = instanceMatch ? parseInt(instanceMatch[1], 10) : 1;

      if (!normalizedAlignments[normalizedKey]) {
        normalizedAlignments[normalizedKey] = [];
      }
      normalizedAlignments[normalizedKey].push({ value, instance: instanceNum, originalKey: key });
    }

    console.log('Normalized alignments:', normalizedAlignments);

    // 3. Build source word index map with instance tracking
    const sourceWordToIndices = new Map(); // Map<normalizedWord, [indices]>
    sourceTokens.forEach((word, index) => {
      const normalized = normalizeLLMWord(word);
      if (!sourceWordToIndices.has(normalized)) {
        sourceWordToIndices.set(normalized, []);
      }
      sourceWordToIndices.get(normalized).push(index);
    });

    console.log('Source word to indices map:', Array.from(sourceWordToIndices.entries()));

    // 4. Build target phrase to indices map
    const targetPhraseToIndices = new Map(); // Map<normalizedPhrase, [indices]>

    // For single word matches
    targetTokens.forEach((word, index) => {
      const normalized = normalizeLLMWord(word);
      if (!targetPhraseToIndices.has(normalized)) {
        targetPhraseToIndices.set(normalized, [index]);
      }
    });

    // For multi-word phrases, build all possible n-grams
    for (let length = 2; length <= targetTokens.length; length++) {
      for (let start = 0; start <= targetTokens.length - length; start++) {
        const phrase = targetTokens.slice(start, start + length).join(' ');
        const normalized = normalizeLLMWord(phrase);
        const indices = Array.from({ length }, (_, i) => start + i);
        targetPhraseToIndices.set(normalized, indices);
      }
    }

    console.log('Target phrase to indices map (sample):',
      Array.from(targetPhraseToIndices.entries()).slice(0, 10));

    // 5. Group alignments by target phrase value
    const phraseGroups = new Map(); // Map<targetPhrase, Set<sourceWordIndices>>

    for (const [normalizedSourceWord, instances] of Object.entries(normalizedAlignments)) {
      const sourceIndices = sourceWordToIndices.get(normalizedSourceWord) || [];

      instances.forEach(({ value, instance }) => {
        if (value === null) {
          // Skip null alignments
          return;
        }

        const normalizedValue = normalizeLLMWord(value);

        if (!phraseGroups.has(normalizedValue)) {
          phraseGroups.set(normalizedValue, new Set());
        }

        // Add the specific instance index
        const instanceIndex = instance - 1; // Convert to 0-based
        if (sourceIndices[instanceIndex] !== undefined) {
          phraseGroups.get(normalizedValue).add(sourceIndices[instanceIndex]);
        } else if (sourceIndices.length === 1) {
          // Only one occurrence, use it
          phraseGroups.get(normalizedValue).add(sourceIndices[0]);
        }
      });
    }

    console.log('Phrase groups:', Array.from(phraseGroups.entries()));

    // 6. Build final alignment groups with colors
    const alignmentGroups = [];
    let colorIndex = 0;

    for (const [targetPhrase, sourceIndicesSet] of phraseGroups) {
      const sourceIndices = Array.from(sourceIndicesSet).sort((a, b) => a - b);
      const targetIndices = targetPhraseToIndices.get(targetPhrase) || [];

      if (sourceIndices.length > 0 && targetIndices.length > 0) {
        alignmentGroups.push({
          sourceWords: sourceIndices,
          targetWords: targetIndices,
          color: LLM_HIGHLIGHT_COLORS[colorIndex % LLM_HIGHLIGHT_COLORS.length]
        });

        console.log(`Group ${colorIndex}:`,
          sourceIndices.map(i => sourceTokens[i]),
          '→',
          targetIndices.map(i => targetTokens[i]),
          LLM_HIGHLIGHT_COLORS[colorIndex % LLM_HIGHLIGHT_COLORS.length]
        );

        colorIndex++;
      }
    }

    console.log('Final alignment groups:', alignmentGroups);
    return alignmentGroups;

  } catch (error) {
    console.error('Error parsing LLM alignment:', error);
    return [];
  }
}

/**
 * Normalize a word or phrase for matching (lowercase, trim)
 * Preserves spaces for multi-word phrases
 *
 * @param {string} text - Word or phrase to normalize
 * @returns {string} - Normalized text
 */
function normalizeLLMWord(text) {
  if (!text || typeof text !== 'string') return '';

  return text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s\u00C0-\u017F'-]/g, '') // Remove punctuation except apostrophes, preserve accented characters
    .replace(/\s+/g, ' '); // Normalize multiple spaces to single space
}
