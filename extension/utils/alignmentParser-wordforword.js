/**
 * Word-for-Word Alignment Parser
 * Converts LLM-generated word alignments to color-coded alignment groups
 * Includes post-processing to normalize LLM output to match tokenizer behavior
 */

// Color palette for alignment groups
const WFW_HIGHLIGHT_COLORS = [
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
 * Normalizes a word to match tokenizer output
 * - Removes punctuation (except apostrophes within words)
 * - Preserves special characters (ë, ï, ö, ü, é, è, à, ç, ä, ß, etc.)
 * - Preserves capitalization
 *
 * @param {string} word - The word to normalize
 * @returns {string} - Normalized word matching tokenizer output
 */
function normalizeWord(word) {
  if (!word || typeof word !== 'string') {
    return '';
  }

  // Match the tokenizer regex using Unicode property escapes
  // \p{L} = any Unicode letter, \p{N} = any Unicode number
  // Include hyphens and apostrophes for compound words
  // This properly handles accented characters (é, ë, ï, ö, ü, etc.)
  const match = word.match(/[\p{L}\p{N}'-]+/u);
  return match ? match[0] : word;
}

/**
 * Post-processes LLM alignments to normalize keys and values
 * Handles cases where LLM includes punctuation or extra characters
 * Splits hyphenated/multi-word values into arrays
 *
 * @param {Object} rawAlignments - Raw alignment object from LLM
 * @returns {Object} - Normalized alignments
 */
function normalizeAlignments(rawAlignments) {
  if (!rawAlignments || typeof rawAlignments !== 'object') {
    return {};
  }

  const normalized = {};

  for (const [key, value] of Object.entries(rawAlignments)) {
    // Normalize the key
    const normalizedKey = normalizeWord(key);

    if (!normalizedKey) continue; // Skip empty keys

    // Normalize the value(s)
    if (value === null) {
      normalized[normalizedKey] = null;
    } else if (Array.isArray(value)) {
      // Array of words - normalize each
      normalized[normalizedKey] = value
        .map(v => normalizeWord(v))
        .filter(v => v.length > 0);
    } else if (typeof value === 'string') {
      // Check if value contains spaces (multi-word, but keep hyphens!)
      // e.g., "come back" → ["come", "back"]
      // but "much-moved" → "much-moved" (single token)
      const words = value.split(/\s+/).filter(w => w.length > 0);

      if (words.length > 1) {
        // Multi-word value separated by spaces - normalize each word
        normalized[normalizedKey] = words
          .map(w => normalizeWord(w))
          .filter(w => w.length > 0);
      } else {
        // Single word (may contain hyphens like "much-moved")
        const normalizedValue = normalizeWord(value);
        if (normalizedValue) {
          normalized[normalizedKey] = normalizedValue;
        }
      }
    }
  }

  return normalized;
}

/**
 * Main function: Parse LLM alignment object to word-level groups
 *
 * @param {string} sourceText - Original source text
 * @param {string} targetText - Translated target text (word-for-word)
 * @param {Object} alignments - Alignment object from LLM
 * @returns {Array} - Array of alignment groups with sourceWords, targetWords, and color
 *
 * Example:
 * Input:
 *   sourceText: "Ik bel je op.",
 *   targetText: "I call you up.",
 *   alignments: { "Ik": "I", "bel": "call", "je": "you", "op": "up" }
 *
 * Output: [
 *   { sourceWords: [0], targetWords: [0], color: '#FFE5B4' }, // Ik -> I
 *   { sourceWords: [1], targetWords: [1], color: '#B4E5FF' }, // bel -> call
 *   { sourceWords: [2], targetWords: [2], color: '#C7FFB4' }, // je -> you
 *   { sourceWords: [3], targetWords: [3], color: '#FFB4E5' }  // op -> up
 * ]
 */
function parseWordForWordAlignment(sourceText, targetText, alignments) {
  if (!alignments || !sourceText || !targetText) {
    console.warn('Missing alignment data, returning empty array');
    return [];
  }

  try {
    // 0. Normalize alignments first (post-process LLM output)
    const normalizedAlignments = normalizeAlignments(alignments);

    console.log('Raw alignments:', alignments);
    console.log('Normalized alignments:', normalizedAlignments);

    // 1. Tokenize both sentences
    const sourceTokens = tokenize(sourceText);
    const targetTokens = tokenize(targetText);

    console.log('Source tokens:', sourceTokens);
    console.log('Target tokens:', targetTokens);

    if (sourceTokens.length === 0 || targetTokens.length === 0) {
      console.warn('Tokenization failed, returning empty array');
      return [];
    }

    // 2. Build source token to index map (handling duplicates with _2, _3 suffixes)
    const sourceTokenToIndices = buildTokenIndexMap(sourceTokens);

    // 3. Build target token to index map
    const targetTokenToIndices = buildTokenIndexMap(targetTokens);

    console.log('Source token map:', sourceTokenToIndices);
    console.log('Target token map:', targetTokenToIndices);

    // 4. Process alignments IN SOURCE WORD ORDER
    // First, collect all alignments with their source indices for sorting
    const alignmentEntries = [];

    for (const [sourceKey, targetValue] of Object.entries(normalizedAlignments)) {
      const sourceIndices = getIndicesForKey(sourceKey, sourceTokenToIndices);
      if (sourceIndices.length === 0) continue;

      alignmentEntries.push({
        sourceKey,
        targetValue,
        sourceIdx: sourceIndices[0]
      });
    }

    // Sort by source index to ensure sequential processing matches source word order
    alignmentEntries.sort((a, b) => a.sourceIdx - b.sourceIdx);

    console.log('Sorted alignment entries:', alignmentEntries);

    // Now process in source word order
    const groups = [];
    let colorIndex = 0;
    const processedSourceIndices = new Set();
    const usedTargetIndices = new Map(); // Map<word, Set<usedIndices>>

    for (const { sourceKey, targetValue, sourceIdx } of alignmentEntries) {
      if (processedSourceIndices.has(sourceIdx)) {
        console.log(`  ✗ Source index ${sourceIdx} already processed`);
        continue;
      }

      // Handle null values (no translation)
      if (targetValue === null) {
        groups.push({
          sourceWords: [sourceIdx],
          targetWords: [], // No target word
          color: WFW_HIGHLIGHT_COLORS[colorIndex % WFW_HIGHLIGHT_COLORS.length]
        });
        processedSourceIndices.add(sourceIdx);
        colorIndex++;
        continue;
      }

      console.log(`Processing "${sourceKey}":`, { sourceIdx, targetValue });

      // Get target word indices (could be string or array)
      let targetIndices = [];
      if (Array.isArray(targetValue)) {
        // Multiple target words
        for (const targetWord of targetValue) {
          const indices = getNextAvailableIndicesWithMarkerSupport(
            targetWord, targetTokenToIndices, usedTargetIndices
          );
          targetIndices.push(...indices);
        }
      } else {
        // Single target word - use smart lookup with marker support
        targetIndices = getNextAvailableIndicesWithMarkerSupport(
          targetValue, targetTokenToIndices, usedTargetIndices
        );
      }

      console.log(`  → sourceIdx: ${sourceIdx}, targetIndices: [${targetIndices}]`);

      groups.push({
        sourceWords: [sourceIdx],
        targetWords: targetIndices.sort((a, b) => a - b),
        color: WFW_HIGHLIGHT_COLORS[colorIndex % WFW_HIGHLIGHT_COLORS.length]
      });
      processedSourceIndices.add(sourceIdx);
      colorIndex++;
      console.log(`  ✓ Created group ${colorIndex - 1}`);
    }

    console.log('=== FINAL ALIGNMENT GROUPS ===');
    groups.forEach((group, idx) => {
      console.log(`Group ${idx}:`, {
        sourceWords: group.sourceWords,
        targetWords: group.targetWords,
        color: group.color
      });
    });

    return groups;
  } catch (error) {
    console.error('Error parsing word-for-word alignment:', error);
    return [];
  }
}

/**
 * Builds a map of token text to array of indices (for handling duplicates)
 *
 * @param {Array<string>} tokens - Array of word tokens
 * @returns {Map<string, Array<number>>} - Map of token text to indices
 *
 * Example: ["de", "kat", "de"] -> { "de": [0, 2], "kat": [1] }
 */
function buildTokenIndexMap(tokens) {
  const map = new Map();

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    const normalizedToken = token.toLowerCase();

    if (!map.has(normalizedToken)) {
      map.set(normalizedToken, []);
    }
    map.get(normalizedToken).push(i);
  }

  return map;
}

/**
 * Gets indices for a key, handling duplicate suffixes like "_2", "_3"
 *
 * @param {string} key - The key from alignments (e.g., "de", "de_2")
 * @param {Map<string, Array<number>>} tokenMap - Map of tokens to indices
 * @returns {Array<number>} - Array of matching indices
 */
function getIndicesForKey(key, tokenMap) {
  // Check if key has duplicate suffix (e.g., "de_2")
  const match = key.match(/^(.+)_(\d+)$/);

  if (match) {
    // Extract base word and occurrence number
    const baseWord = match[1].toLowerCase();
    const occurrenceNum = parseInt(match[2], 10);

    const indices = tokenMap.get(baseWord);
    if (indices && indices.length >= occurrenceNum) {
      // Return the nth occurrence (0-indexed, so occurrence 2 = index 1)
      return [indices[occurrenceNum - 1]];
    }
  } else {
    // No suffix - get first occurrence
    const normalizedKey = key.toLowerCase();
    const indices = tokenMap.get(normalizedKey);
    if (indices && indices.length > 0) {
      return [indices[0]];
    }
  }

  return [];
}

/**
 * Gets the next available index for a word, tracking already-used indices
 * This handles cases where the LLM doesn't add suffixes to duplicate target words
 *
 * @param {string} word - The word to look up
 * @param {Map<string, Array<number>>} tokenMap - Map of tokens to indices
 * @param {Map<string, Set<number>>} usedIndices - Map tracking which indices have been used
 * @returns {Array<number>} - Array with single matching index
 */
function getNextAvailableIndices(word, tokenMap, usedIndices) {
  const normalizedWord = word.toLowerCase();
  const allIndices = tokenMap.get(normalizedWord);

  if (!allIndices || allIndices.length === 0) {
    return [];
  }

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

/**
 * Gets target indices with support for explicit position markers
 * Falls back to sequential assignment if no marker present
 *
 * @param {string} word - The word to look up (may have _1, _2 suffix)
 * @param {Map<string, Array<number>>} tokenMap - Map of tokens to indices
 * @param {Map<string, Set<number>>} usedIndices - Map tracking which indices have been used
 * @returns {Array<number>} - Array with single matching index
 */
function getNextAvailableIndicesWithMarkerSupport(word, tokenMap, usedIndices) {
  // Check if word has position marker (e.g., "the_1", "the_2")
  const markerMatch = word.match(/^(.+)_(\d+)$/);

  if (markerMatch) {
    // Explicit marker - use specific position
    const baseWord = markerMatch[1].toLowerCase();
    const markerNum = parseInt(markerMatch[2], 10);
    const allIndices = tokenMap.get(baseWord);

    if (allIndices && allIndices.length >= markerNum) {
      // markerNum is 1-based, array is 0-based
      return [allIndices[markerNum - 1]];
    }
  }

  // No marker or marker position not found - use sequential assignment
  return getNextAvailableIndices(word, tokenMap, usedIndices);
}

/**
 * Gets color for a specific alignment group index
 *
 * @param {number} groupIndex - Index of the alignment group
 * @returns {string} - Color hex code
 */
function getWfwGroupColor(groupIndex) {
  return WFW_HIGHLIGHT_COLORS[groupIndex % WFW_HIGHLIGHT_COLORS.length];
}
