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
 * Groups source words together when they share overlapping target words
 *
 * @param {Object} simalignResult - Result from getSimAlignments
 * @param {string[]} sourceTokens - Source word tokens
 * @param {string[]} targetTokens - Target word tokens
 * @returns {Array} - Array of alignment groups with sourceWords, targetWords, color
 */
function convertSimAlignToGroups(simalignResult, sourceTokens, targetTokens) {
  const { fwd = [], rev = [] } = simalignResult;

  // Single highlight color for all alignment groups
  const highlightColor = 'rgba(139, 107, 183, 0.3)'; // Purple highlight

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

  // Group source words that share overlapping target words using Union-Find
  const parent = new Map();

  // Initialize each source as its own parent
  for (const srcIdx of sourceToTargets.keys()) {
    parent.set(srcIdx, srcIdx);
  }

  // Find with path compression
  function find(x) {
    if (parent.get(x) !== x) {
      parent.set(x, find(parent.get(x)));
    }
    return parent.get(x);
  }

  // Union two sources into the same group
  function union(x, y) {
    const rootX = find(x);
    const rootY = find(y);
    if (rootX !== rootY) {
      // Always use the smaller index as root for consistent ordering
      if (rootX < rootY) {
        parent.set(rootY, rootX);
      } else {
        parent.set(rootX, rootY);
      }
    }
  }

  // Build target -> sources map to find overlaps
  const targetToSources = new Map();
  for (const [srcIdx, targets] of sourceToTargets.entries()) {
    for (const tgtIdx of targets) {
      if (!targetToSources.has(tgtIdx)) {
        targetToSources.set(tgtIdx, []);
      }
      targetToSources.get(tgtIdx).push(srcIdx);
    }
  }

  // Union sources that share the same target word
  for (const sources of targetToSources.values()) {
    if (sources.length > 1) {
      for (let i = 1; i < sources.length; i++) {
        union(sources[0], sources[i]);
      }
    }
  }

  // Collect sources by their root to form groups
  const rootToSources = new Map();
  for (const srcIdx of sourceToTargets.keys()) {
    const root = find(srcIdx);
    if (!rootToSources.has(root)) {
      rootToSources.set(root, []);
    }
    rootToSources.get(root).push(srcIdx);
  }

  // Create merged alignment groups
  const mergedGroups = [];
  for (const sources of rootToSources.values()) {
    // Merge all targets from all sources in this group
    const allTargets = new Set();
    for (const srcIdx of sources) {
      for (const tgtIdx of sourceToTargets.get(srcIdx)) {
        allTargets.add(tgtIdx);
      }
    }

    mergedGroups.push({
      sourceWords: sources.sort((a, b) => a - b),
      targetWords: Array.from(allTargets).sort((a, b) => a - b)
    });
  }

  // Sort groups by first source index for consistent ordering
  mergedGroups.sort((a, b) => a.sourceWords[0] - b.sourceWords[0]);

  // Assign group IDs and build sparse array indexed by source position
  const groups = [];
  mergedGroups.forEach((group, groupIndex) => {
    group.color = highlightColor; // Same color for all groups
    group.groupId = groupIndex; // Unique ID for this merged group
    // Store the same group reference for each source word in the group
    for (const srcIdx of group.sourceWords) {
      groups[srcIdx] = group;
    }
  });

  console.log('=== SIMALIGN ALIGNMENT GROUPS (MERGED) ===');
  mergedGroups.forEach((group, idx) => {
    const srcWords = group.sourceWords.map(i => sourceTokens[i]);
    const tgtWords = group.targetWords.map(i => targetTokens[i]);
    console.log(`Group ${idx}: [${srcWords.join(', ')}] -> [${tgtWords.join(', ')}]`);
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
