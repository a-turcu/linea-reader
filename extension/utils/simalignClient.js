/**
 * SimAlign API Client
 * Calls the simalign API endpoint for word alignment using the "fr" method
 * (reverse as primary, forward with threshold as fallback)
 * Uses background service worker to avoid mixed content issues
 */

/**
 * Get word alignments using simalign "fr" method
 * Routes through background service worker to handle HTTP requests from HTTPS pages
 *
 * @param {string[]} sourceWords - Array of source language words
 * @param {string[]} targetWords - Array of target language words
 * @returns {Promise<Object>} - { fwd: [[src, tgt], ...], rev: [[src, tgt], ...], sim_matrix: [[...], ...] }
 */
async function getSimAlignments(sourceWords, targetWords) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(
      {
        action: 'simalignAlign',
        data: {
          src_words: sourceWords,
          trg_words: targetWords
        }
      },
      (response) => {
        if (chrome.runtime.lastError) {
          console.error('SimAlign API call failed:', chrome.runtime.lastError);
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }

        if (response && response.success) {
          resolve(response.data);
        } else {
          const errorMsg = response?.error || 'Unknown error';
          console.error('SimAlign API call failed:', errorMsg);
          reject(new Error(errorMsg));
        }
      }
    );
  });
}

/**
 * Convert simalign alignments to alignment groups for rendering
 * Uses reverse alignments as primary (allows many-to-one)
 * Uses forward alignments as fallback for unaligned source words
 *
 * @param {Object} simalignResult - Result from getSimAlignments
 * @param {string[]} sourceTokens - Source word tokens
 * @param {string[]} targetTokens - Target word tokens
 * @returns {Array} - Array of alignment groups with sourceWords, targetWords, color
 */
function convertSimAlignToGroups(simalignResult, sourceTokens, targetTokens) {
  const { fwd = [], rev = [] } = simalignResult;

  // Color palette for alignment groups
  const colors = [
    '#FFE5B4', // Peach
    '#B4E5FF', // Light Blue
    '#C7FFB4', // Light Green
    '#FFB4E5', // Light Pink
    '#E5B4FF', // Light Purple
    '#B4FFE5', // Mint
    '#FFD4B4', // Coral
    '#D4B4FF'  // Lavender
  ];

  // Build reverse alignment map: source_idx -> [target_indices]
  // In rev: each target picks its best source, so we need to invert
  // rev alignments are (src, tgt) pairs where tgt picked src
  const sourceToTargets = new Map();

  for (const [srcIdx, tgtIdx] of rev) {
    if (!sourceToTargets.has(srcIdx)) {
      sourceToTargets.set(srcIdx, new Set());
    }
    sourceToTargets.get(srcIdx).add(tgtIdx);
  }

  // Track which sources have alignments from rev
  const alignedSources = new Set(sourceToTargets.keys());

  // Add forward alignments for unaligned source words
  for (const [srcIdx, tgtIdx] of fwd) {
    if (!alignedSources.has(srcIdx)) {
      sourceToTargets.set(srcIdx, new Set([tgtIdx]));
      alignedSources.add(srcIdx);
    }
  }

  // Create alignment groups
  const groups = [];
  let colorIndex = 0;

  // Sort by source index for consistent ordering
  const sortedSources = Array.from(sourceToTargets.keys()).sort((a, b) => a - b);

  for (const srcIdx of sortedSources) {
    const targets = Array.from(sourceToTargets.get(srcIdx)).sort((a, b) => a - b);

    groups[srcIdx] = {
      sourceWords: [srcIdx],
      targetWords: targets,
      color: colors[colorIndex % colors.length]
    };

    colorIndex++;
  }

  console.log('=== SIMALIGN ALIGNMENT GROUPS ===');
  groups.forEach((group, idx) => {
    if (group) {
      const srcWords = group.sourceWords.map(i => sourceTokens[i]);
      const tgtWords = group.targetWords.map(i => targetTokens[i]);
      console.log(`Group ${idx}: ${srcWords.join(' ')} -> ${tgtWords.join(' ')}`);
    }
  });

  return groups;
}

/**
 * Hybrid alignment using simalign "fr" method
 * Returns alignment groups for both thought-for-thought and word-for-word translations
 *
 * @param {string} sourceText - Original source text
 * @param {string} thoughtTranslation - Thought-for-thought translation
 * @param {string} wordTranslation - Word-for-word translation
 * @returns {Promise<Object>} - { thoughtAlignments, wordAlignments }
 */
async function getHybridAlignments(sourceText, thoughtTranslation, wordTranslation) {
  const sourceTokens = tokenize(sourceText);
  const thoughtTokens = tokenize(thoughtTranslation);
  const wordTokens = tokenize(wordTranslation);

  console.log('=== SIMALIGN HYBRID ALIGNMENT ===');
  console.log('Source tokens:', sourceTokens);
  console.log('Thought tokens:', thoughtTokens);
  console.log('Word tokens:', wordTokens);

  // Get alignments for both translations in parallel
  const [thoughtResult, wordResult] = await Promise.all([
    getSimAlignments(sourceTokens, thoughtTokens),
    getSimAlignments(sourceTokens, wordTokens)
  ]);

  console.log('Thought alignment result:', thoughtResult);
  console.log('Word alignment result:', wordResult);

  // Convert to alignment groups
  const thoughtAlignments = convertSimAlignToGroups(thoughtResult, sourceTokens, thoughtTokens);
  const wordAlignments = convertSimAlignToGroups(wordResult, sourceTokens, wordTokens);

  return {
    thoughtAlignments,
    wordAlignments
  };
}
