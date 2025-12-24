/**
 * Azure Alignment Parser
 * Converts Azure Translator's character-based alignments to word-level alignments
 */

// Color palette for alignment groups
const HIGHLIGHT_COLORS = [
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
 * Main function: Parse Azure alignment string to word-level groups
 *
 * @param {string} sourceText - Original source text
 * @param {string} targetText - Translated target text
 * @param {string} alignmentString - Azure alignment format "0:4-0:4 6:8-6:10"
 * @returns {Array} - Array of alignment groups with sourceWords, targetWords, and color
 *
 * Example:
 * Input: "Ik wil", "I want", "0:1-0:0 3:5-2:5"
 * Output: [
 *   { sourceWords: [0], targetWords: [0], color: '#FFE5B4' },
 *   { sourceWords: [1], targetWords: [1], color: '#B4E5FF' }
 * ]
 */
function parseAzureAlignmentToWordLevel(sourceText, targetText, alignmentString) {
  if (!alignmentString || !sourceText || !targetText) {
    console.warn('Missing alignment data, returning empty array');
    return [];
  }

  try {
    console.log('=== AZURE ALIGNMENT PARSING ===');
    console.log('Source text:', sourceText);
    console.log('Target text:', targetText);
    console.log('Alignment string:', alignmentString);

    // 1. Tokenize both sentences
    const sourceTokens = tokenize(sourceText);
    const targetTokens = tokenize(targetText);

    console.log('Source tokens:', sourceTokens);
    console.log('Target tokens:', targetTokens);

    if (sourceTokens.length === 0 || targetTokens.length === 0) {
      console.warn('Tokenization failed, returning empty array');
      return [];
    }

    // 2. Build character-to-word-index maps
    const sourceCharToWordIndex = buildCharToWordMap(sourceText, sourceTokens);
    const targetCharToWordIndex = buildCharToWordMap(targetText, targetTokens);

    console.log('Source char-to-word map:', sourceCharToWordIndex);
    console.log('Target char-to-word map:', targetCharToWordIndex);

    // 3. Parse alignment string
    const charMappings = alignmentString.trim().split(' ');
    const wordMappings = new Map(); // Map<sourceWordIndex, Set<targetWordIndex>>

    console.log('Processing', charMappings.length, 'character mappings...');

    for (const mapping of charMappings) {
      if (!mapping || !mapping.includes('-')) continue;

      const [sourceRange, targetRange] = mapping.split('-');
      if (!sourceRange || !targetRange) continue;

      const sourceRangeParts = sourceRange.split(':');
      const targetRangeParts = targetRange.split(':');

      if (sourceRangeParts.length !== 2 || targetRangeParts.length !== 2) continue;

      const srcStart = parseInt(sourceRangeParts[0], 10);
      const srcEnd = parseInt(sourceRangeParts[1], 10);
      const tgtStart = parseInt(targetRangeParts[0], 10);
      const tgtEnd = parseInt(targetRangeParts[1], 10);

      if (isNaN(srcStart) || isNaN(srcEnd) || isNaN(tgtStart) || isNaN(tgtEnd)) continue;

      // Convert character ranges to word indices
      const sourceWordIndices = getWordIndicesInRange(sourceCharToWordIndex, srcStart, srcEnd);
      const targetWordIndices = getWordIndicesInRange(targetCharToWordIndex, tgtStart, tgtEnd);

      // Debug log for each mapping
      const sourceWords = Array.from(sourceWordIndices).map(i => sourceTokens[i]);
      const targetWords = Array.from(targetWordIndices).map(i => targetTokens[i]);

      console.log(`Char ${srcStart}:${srcEnd} [${sourceText.substring(srcStart, srcEnd + 1)}] → ${tgtStart}:${tgtEnd} [${targetText.substring(tgtStart, tgtEnd + 1)}]`);
      console.log(`  → Word indices: [${Array.from(sourceWordIndices)}] (${sourceWords}) → [${Array.from(targetWordIndices)}] (${targetWords})`);

      // Record mappings
      for (const srcIdx of sourceWordIndices) {
        if (!wordMappings.has(srcIdx)) {
          wordMappings.set(srcIdx, new Set());
        }
        for (const tgtIdx of targetWordIndices) {
          wordMappings.get(srcIdx).add(tgtIdx);
        }
      }
    }

    // 4. Convert to alignment groups with colors
    const groups = createAlignmentGroups(wordMappings, HIGHLIGHT_COLORS);

    console.log('=== AZURE ALIGNMENT GROUPS ===');
    groups.forEach((group, idx) => {
      console.log(`Azure Group ${idx}:`, {
        sourceWords: group.sourceWords,
        targetWords: group.targetWords,
        color: group.color
      });
    });

    return groups;
  } catch (error) {
    console.error('Error parsing Azure alignment:', error);
    return [];
  }
}

/**
 * Builds character-to-word-index mapping
 * Maps each character position in the text to the index of the word it belongs to
 *
 * @param {string} text - The text to map
 * @param {Array<string>} tokens - Array of word tokens
 * @returns {Array<number>} - Array where charToWordIndex[i] = word index for character i
 *
 * Example: "Ik wil" with tokens ["Ik", "wil"]
 * Returns: [0, 0, -1, 1, 1, 1] (0,0 for "Ik", -1 for space, 1,1,1 for "wil")
 */
function buildCharToWordMap(text, tokens) {
  const charToWordIndex = new Array(text.length).fill(-1);
  let charPos = 0;

  for (let wordIdx = 0; wordIdx < tokens.length; wordIdx++) {
    const word = tokens[wordIdx];
    const wordStart = text.indexOf(word, charPos);

    if (wordStart !== -1) {
      for (let i = wordStart; i < wordStart + word.length; i++) {
        if (i < text.length) {
          charToWordIndex[i] = wordIdx;
        }
      }
      charPos = wordStart + word.length;
    }
  }

  return charToWordIndex;
}

/**
 * Get word indices within a character range
 * Converts a range of character positions to the set of word indices they belong to
 *
 * @param {Array<number>} charToWordMap - Character-to-word mapping array
 * @param {number} startChar - Start character position (inclusive)
 * @param {number} endChar - End character position (inclusive)
 * @returns {Set<number>} - Set of word indices in this range
 */
function getWordIndicesInRange(charToWordMap, startChar, endChar) {
  const wordIndices = new Set();

  for (let i = startChar; i <= endChar && i < charToWordMap.length; i++) {
    const wordIdx = charToWordMap[i];
    if (wordIdx !== -1) {
      wordIndices.add(wordIdx);
    }
  }

  return wordIndices;
}

/**
 * Creates colored alignment groups from word mappings
 * IMPORTANT: Group index matches source word index (may create sparse array)
 * This ensures consistent group IDs even when some words have no alignment
 *
 * @param {Map} wordMappings - Map of source word index to Set of target word indices
 * @param {Array<string>} colorPalette - Array of color hex codes
 * @returns {Array} - Sparse array where groups[sourceIdx] = alignment group
 */
function createAlignmentGroups(wordMappings, colorPalette) {
  const groups = [];

  // Create sparse array where index = source word index
  for (const [sourceWordIdx, targetWordIndices] of wordMappings.entries()) {
    groups[sourceWordIdx] = {
      sourceWords: [sourceWordIdx],
      targetWords: Array.from(targetWordIndices).sort((a, b) => a - b),
      color: colorPalette[sourceWordIdx % colorPalette.length]
    };
  }

  return groups;
}

/**
 * Creates simple index-based alignment for word-for-word translation
 * Since word-for-word maintains exact order: word[i] → word[i]
 *
 * @param {Array<string>} sourceTokens - Source word tokens
 * @param {Array<string>} targetTokens - Target word tokens
 * @returns {Array} - Array of alignment groups with 1:1 mapping
 */
function createIndexBasedAlignment(sourceTokens, targetTokens) {
  const alignments = [];
  const maxLength = Math.max(sourceTokens.length, targetTokens.length);

  for (let i = 0; i < maxLength; i++) {
    alignments.push({
      sourceWords: i < sourceTokens.length ? [i] : [],
      targetWords: i < targetTokens.length ? [i] : [],
      color: HIGHLIGHT_COLORS[i % HIGHLIGHT_COLORS.length]
    });
  }

  return alignments;
}

/**
 * Gets color for a specific alignment group index
 *
 * @param {number} groupIndex - Index of the alignment group
 * @returns {string} - Color hex code
 */
function getGroupColor(groupIndex) {
  return HIGHLIGHT_COLORS[groupIndex % HIGHLIGHT_COLORS.length];
}
