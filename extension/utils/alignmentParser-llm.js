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

    // 4. Build target word to indices map (tracks ALL occurrences of each word)
    const targetWordToIndices = new Map(); // Map<normalizedWord, [indices]>

    // For single word matches - track ALL occurrences
    targetTokens.forEach((word, index) => {
      const normalized = normalizeLLMWord(word);
      if (!targetWordToIndices.has(normalized)) {
        targetWordToIndices.set(normalized, []);
      }
      targetWordToIndices.get(normalized).push(index);
    });

    // For multi-word phrases, build all possible n-grams
    const targetPhraseToIndices = new Map(); // Map<normalizedPhrase, [indices]>
    for (let length = 2; length <= targetTokens.length; length++) {
      for (let start = 0; start <= targetTokens.length - length; start++) {
        const phrase = targetTokens.slice(start, start + length).join(' ');
        const normalized = normalizeLLMWord(phrase);
        const indices = Array.from({ length }, (_, i) => start + i);
        targetPhraseToIndices.set(normalized, indices);
      }
    }

    console.log('Target word to indices map:', Array.from(targetWordToIndices.entries()));
    console.log('Target phrase to indices map (sample):',
      Array.from(targetPhraseToIndices.entries()).slice(0, 10));

    // 5. Build alignment groups - ONE PER SOURCE WORD (not grouped by target)
    // This fixes the issue where repeated words with same translation share highlights
    const alignmentGroups = [];
    let colorIndex = 0;

    // Track which target indices have been used for each normalized target word
    const usedTargetIndices = new Map(); // Map<normalizedWord, Set<usedIndices>>

    // First, build a list of alignments with their source indices for sorting
    const sortedAlignments = [];

    for (const [normalizedSourceWord, instances] of Object.entries(normalizedAlignments)) {
      const sourceIndices = sourceWordToIndices.get(normalizedSourceWord) || [];

      instances.forEach(({ value, instance, originalKey }) => {
        if (value === null) return; // Skip null alignments

        const instanceIndex = instance - 1; // Convert to 0-based
        const sourceIdx = sourceIndices[instanceIndex] !== undefined
          ? sourceIndices[instanceIndex]
          : (sourceIndices.length === 1 ? sourceIndices[0] : null);

        if (sourceIdx === null) return;

        // Check if target value has position marker (e.g., "the_1", "the_2")
        const targetMarkerMatch = value.match(/_(\d+)$/);
        const hasTargetMarker = !!targetMarkerMatch;
        const targetMarkerNum = hasTargetMarker ? parseInt(targetMarkerMatch[1], 10) : null;
        const baseTargetValue = hasTargetMarker ? value.replace(/_\d+$/, '') : value;

        sortedAlignments.push({
          sourceIdx,
          targetValue: value,
          baseTargetValue: normalizeLLMWord(baseTargetValue),
          hasTargetMarker,
          targetMarkerNum,
          originalKey
        });
      });
    }

    // Sort by source index to process in source word order
    sortedAlignments.sort((a, b) => a.sourceIdx - b.sourceIdx);

    console.log('Sorted alignments:', sortedAlignments);

    // Process each alignment to create groups
    for (const alignment of sortedAlignments) {
      const { sourceIdx, baseTargetValue, hasTargetMarker, targetMarkerNum } = alignment;

      let targetIndices;

      // Check if it's a multi-word phrase first
      if (baseTargetValue.includes(' ')) {
        // Multi-word phrase - look up in phrase map
        targetIndices = targetPhraseToIndices.get(baseTargetValue) || [];
      } else if (hasTargetMarker) {
        // LLM provided explicit target position - use it directly
        targetIndices = getTargetIndicesByMarker(baseTargetValue, targetMarkerNum, targetWordToIndices);
      } else {
        // No target marker - use sequential assignment based on source order
        targetIndices = getNextAvailableTargetIndices(baseTargetValue, targetWordToIndices, usedTargetIndices);
      }

      if (targetIndices.length > 0) {
        alignmentGroups.push({
          sourceWords: [sourceIdx],
          targetWords: targetIndices,
          color: LLM_HIGHLIGHT_COLORS[colorIndex % LLM_HIGHLIGHT_COLORS.length]
        });

        console.log(`Group ${colorIndex}:`,
          [sourceTokens[sourceIdx]],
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

/**
 * Get target indices using explicit position marker from LLM
 *
 * @param {string} normalizedWord - The base target word (without marker)
 * @param {number} markerNum - The position marker number (1-based)
 * @param {Map} targetWordToIndices - Map of words to all their indices
 * @returns {Array<number>} - Array with single matching target index
 */
function getTargetIndicesByMarker(normalizedWord, markerNum, targetWordToIndices) {
  const allIndices = targetWordToIndices.get(normalizedWord);
  if (!allIndices || allIndices.length === 0) return [];

  // markerNum is 1-based, array is 0-based
  const targetIndex = markerNum - 1;
  if (targetIndex >= 0 && targetIndex < allIndices.length) {
    return [allIndices[targetIndex]];
  }

  // Fallback to first available if marker position doesn't exist
  return [allIndices[0]];
}

/**
 * Get next available target indices using sequential assignment
 * This is the fallback when LLM doesn't provide target markers
 *
 * @param {string} normalizedWord - The target word to find
 * @param {Map} targetWordToIndices - Map of words to all their indices
 * @param {Map} usedIndices - Track of already-used indices per word
 * @returns {Array<number>} - Array with single matching index
 */
function getNextAvailableTargetIndices(normalizedWord, targetWordToIndices, usedIndices) {
  const allIndices = targetWordToIndices.get(normalizedWord);
  if (!allIndices || allIndices.length === 0) return [];

  // Get set of already-used indices for this word
  if (!usedIndices.has(normalizedWord)) {
    usedIndices.set(normalizedWord, new Set());
  }
  const used = usedIndices.get(normalizedWord);

  // Find first unused index
  for (const idx of allIndices) {
    if (!used.has(idx)) {
      used.add(idx); // Mark as used
      return [idx];
    }
  }

  // All indices used - return last one as fallback
  return [allIndices[allIndices.length - 1]];
}
