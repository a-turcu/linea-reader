/**
 * Alignment utilities
 * Ported from extension/utils/simalignClient.js
 */

import { AlignmentGroup, RawAlignment, GradedPair, AlignmentPairInfo } from '@/types/translation';

export type HighlightIntensity = 'highlight' | 'none';

/**
 * Get highlight intensity — unified, no confidence split.
 */
export function getHighlightIntensity(_isConfident: boolean): HighlightIntensity {
  return 'highlight';
}

/**
 * Get CSS classes for alignment highlight (sienna accent from DESIGN.md)
 */
export function getHighlightClass(intensity: HighlightIntensity): string {
  if (intensity === 'highlight') {
    return 'bg-primary/20 rounded-sm';
  }
  return '';
}

/**
 * Convert raw SimAlign alignments to alignment groups for rendering.
 *
 * Source words that share any target word are merged into a single group
 * via Union-Find, so hovering any word in the group highlights the whole
 * mapping (e.g. "aan het" → "is" highlights both source words together).
 */
export function convertSimAlignToGroups(
  simalignResult: RawAlignment,
  sourceTokens: string[],
  targetTokens: string[]
): AlignmentGroup[] {
  const { fwd = [], primary = [], graded = [] } = simalignResult;

  // Single highlight color for all alignment groups (sienna accent)
  const highlightColor = 'rgba(196, 97, 31, 0.2)';

  // Build graded info map for fast lookup: "srcIdx-tgtIdx" -> {score, gap, confident}
  const gradedInfo = new Map<string, AlignmentPairInfo>();
  for (const pair of graded) {
    gradedInfo.set(`${pair.src}-${pair.tgt}`, {
      score: pair.score,
      gap: pair.gap ?? 1.0,
      confident: pair.confident ?? true  // Default to confident for backward compat
    });
  }

  // Build source -> targets map from primary alignments
  const sourceToTargets = new Map<number, Set<number>>();

  for (const [srcIdx, tgtIdx] of primary) {
    if (!sourceToTargets.has(srcIdx)) {
      sourceToTargets.set(srcIdx, new Set());
    }
    sourceToTargets.get(srcIdx)!.add(tgtIdx);
  }

  // Track which sources have alignments from primary
  const alignedSources = new Set(sourceToTargets.keys());

  // Add forward alignments for unaligned source words
  for (const [srcIdx, tgtIdx] of fwd) {
    if (!alignedSources.has(srcIdx)) {
      sourceToTargets.set(srcIdx, new Set([tgtIdx]));
      alignedSources.add(srcIdx);
    }
  }

  // Build reverse map: target -> source words that align to it
  const targetToSources = new Map<number, number[]>();
  for (const [srcIdx, targets] of sourceToTargets.entries()) {
    for (const tgtIdx of targets) {
      if (!targetToSources.has(tgtIdx)) {
        targetToSources.set(tgtIdx, []);
      }
      targetToSources.get(tgtIdx)!.push(srcIdx);
    }
  }

  // Union-Find to merge source words that share any target word
  const parent = new Map<number, number>();
  const find = (x: number): number => {
    if (!parent.has(x)) parent.set(x, x);
    if (parent.get(x) !== x) parent.set(x, find(parent.get(x)!));
    return parent.get(x)!;
  };
  const union = (a: number, b: number) => {
    const ra = find(a), rb = find(b);
    if (ra !== rb) parent.set(ra, rb);
  };

  // Initialize all source indices
  for (const srcIdx of sourceToTargets.keys()) {
    parent.set(srcIdx, srcIdx);
  }

  // Merge source words that share a target word
  for (const sources of targetToSources.values()) {
    for (let i = 1; i < sources.length; i++) {
      union(sources[0], sources[i]);
    }
  }

  // Group source words by their root
  const componentMap = new Map<number, number[]>();
  for (const srcIdx of sourceToTargets.keys()) {
    const root = find(srcIdx);
    if (!componentMap.has(root)) componentMap.set(root, []);
    componentMap.get(root)!.push(srcIdx);
  }

  // Create one alignment group per connected component
  const groups: AlignmentGroup[] = [];
  let groupId = 0;

  for (const srcIndices of componentMap.values()) {
    const sortedSrcIndices = srcIndices.sort((a, b) => a - b);

    // Collect all target words and pairInfo for this component
    const allTargets = new Set<number>();
    const pairInfo = new Map<string, AlignmentPairInfo>();

    for (const srcIdx of sortedSrcIndices) {
      for (const tgtIdx of sourceToTargets.get(srcIdx)!) {
        allTargets.add(tgtIdx);
        const pairKey = `${srcIdx}-${tgtIdx}`;
        const info = gradedInfo.get(pairKey);
        if (info !== undefined) {
          pairInfo.set(pairKey, info);
        }
      }
    }

    const group: AlignmentGroup = {
      sourceWords: sortedSrcIndices,
      targetWords: Array.from(allTargets).sort((a, b) => a - b),
      groupId: groupId++,
      color: highlightColor,
      pairInfo
    };

    // Store at every source index in this component (same reference)
    for (const srcIdx of sortedSrcIndices) {
      groups[srcIdx] = group;
    }
  }

  return groups;
}

/**
 * Check if indices form a consecutive sequence
 */
export function checkConsecutive(indices: number[]): boolean {
  for (let k = 0; k < indices.length - 1; k++) {
    if (indices[k + 1] !== indices[k] + 1) return false;
  }
  return true;
}

// Opening punctuation should appear before the next word, not after previous word
// Note: Quotes (" ') are ambiguous (can be opening or closing), so we don't include them here
// to avoid losing closing quotes at sentence endings. They'll appear after the previous word.
const OPENING_PUNCT = new Set(['(', '[', '{', '¿', '¡', '«', '‹', '„', '‚']);

// Normalize quotes to ASCII for matching (handles curly vs straight quote mismatches)
export function normalizeQuotes(str: string): string {
  return str
    .replace(/[\u2018\u2019\u201A\u201B\u2032\u2035`]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F\u00AB\u00BB\u2033\u2036\u301D\u301E]/g, '"');
}

const normalizeForMatching = normalizeQuotes;

/**
 * Merge idiom groups into alignment groups.
 * For each detected idiom, creates a single merged AlignmentGroup
 * covering all source words and their union of target words,
 * overwriting the original per-word groups.
 */
export function mergeIdiomGroups(
  groups: AlignmentGroup[],
  idioms: { indices: number[] }[],
): AlignmentGroup[] {
  if (idioms.length === 0) return groups;

  // Copy the sparse array (don't mutate input)
  const merged = [...groups];

  // Track which indices have already been merged (for overlapping idioms)
  const assignedGroup = new Map<number, AlignmentGroup>();

  // Find max groupId for assigning new ids
  let maxGroupId = 0;
  for (const g of merged) {
    if (g && g.groupId > maxGroupId) maxGroupId = g.groupId;
  }

  for (const idiom of idioms) {
    // Check if any index in this idiom was already assigned to a merged group
    let existingGroup: AlignmentGroup | undefined;
    for (const idx of idiom.indices) {
      const assigned = assignedGroup.get(idx);
      if (assigned) {
        existingGroup = assigned;
        break;
      }
    }

    // Collect all source indices (including existing group's if overlapping)
    const allSourceIndices = new Set(idiom.indices);
    if (existingGroup) {
      for (const idx of existingGroup.sourceWords) {
        allSourceIndices.add(idx);
      }
    }

    // Collect union of target words and pairInfo from all constituent groups
    const allTargetWords = new Set<number>();
    const allPairInfo = new Map<string, AlignmentPairInfo>();

    if (existingGroup) {
      for (const tgt of existingGroup.targetWords) allTargetWords.add(tgt);
      if (existingGroup.pairInfo) {
        for (const [k, v] of existingGroup.pairInfo) allPairInfo.set(k, v);
      }
    }

    for (const idx of idiom.indices) {
      const group = merged[idx];
      if (!group || group === existingGroup) continue;
      for (const tgt of group.targetWords) allTargetWords.add(tgt);
      if (group.pairInfo) {
        for (const [k, v] of group.pairInfo) allPairInfo.set(k, v);
      }
    }

    const sortedSourceWords = [...allSourceIndices].sort((a, b) => a - b);
    const sortedTargetWords = [...allTargetWords].sort((a, b) => a - b);

    const mergedGroup: AlignmentGroup = {
      sourceWords: sortedSourceWords,
      targetWords: sortedTargetWords,
      groupId: existingGroup ? existingGroup.groupId : ++maxGroupId,
      isIdiom: true,
      pairInfo: allPairInfo.size > 0 ? allPairInfo : undefined,
    };

    console.log(`[idiom-merge] src=[${sortedSourceWords}] → tgt=[${sortedTargetWords}] pairInfo=${allPairInfo.size} keys`, mergedGroup);

    for (const idx of sortedSourceWords) {
      merged[idx] = mergedGroup;
      assignedGroup.set(idx, mergedGroup);
    }
  }

  return merged;
}

/**
 * Extract punctuation positions from original text
 * Returns punctuation that appears before first token, before each token, and after each token
 *
 * Handles opening vs closing punctuation:
 * - Closing punctuation (. , ) ] } " etc.) appears after the previous token
 * - Opening punctuation (( [ { " etc.) appears before the next token
 */
export function extractPunctuation(
  text: string,
  tokens: string[]
): {
  beforeFirst: string;
  afterTokens: Array<{ afterTokenIndex: number; punct: string }>;
  beforeTokens: Array<{ beforeTokenIndex: number; punct: string }>;
} {
  const punctuationMap: {
    beforeFirst: string;
    afterTokens: Array<{ afterTokenIndex: number; punct: string }>;
    beforeTokens: Array<{ beforeTokenIndex: number; punct: string }>;
  } = { beforeFirst: '', afterTokens: [], beforeTokens: [] };

  if (!tokens || tokens.length === 0) return punctuationMap;

  // Normalize text for matching (handles curly vs straight quote differences)
  const normalizedText = normalizeForMatching(text);

  let searchPos = 0;

  const normalizedFirstToken = normalizeForMatching(tokens[0]);
  const firstTokenPos = normalizedText.indexOf(normalizedFirstToken);
  if (firstTokenPos > 0) {
    const beforeFirst = text.substring(0, firstTokenPos).replace(/\s+/g, '');
    if (beforeFirst) {
      punctuationMap.beforeFirst = beforeFirst;
    }
  }

  tokens.forEach((token, idx) => {
    const normalizedToken = normalizeForMatching(token);
    const tokenPos = normalizedText.indexOf(normalizedToken, searchPos);
    if (tokenPos === -1) return;

    const tokenEnd = tokenPos + normalizedToken.length;
    const nextTokenPos = idx < tokens.length - 1
      ? normalizedText.indexOf(normalizeForMatching(tokens[idx + 1]), tokenEnd)
      : text.length;

    if (nextTokenPos === -1) {
      searchPos = tokenEnd;
      return;
    }

    const betweenTokens = text.substring(tokenEnd, nextTokenPos);
    const allPunct = betweenTokens.replace(/\s+/g, '');

    if (allPunct) {
      // Split punctuation into closing (after current token) and opening (before next token)
      let closingPunct = '';
      let openingPunct = '';

      for (const char of allPunct) {
        if (OPENING_PUNCT.has(char)) {
          // Once we hit opening punct, everything after goes to next token
          openingPunct += char;
        } else if (openingPunct) {
          // Already in opening section, keep adding
          openingPunct += char;
        } else {
          // Still in closing section
          closingPunct += char;
        }
      }

      if (closingPunct) {
        punctuationMap.afterTokens.push({ afterTokenIndex: idx, punct: closingPunct });
      }
      if (openingPunct && idx < tokens.length - 1) {
        punctuationMap.beforeTokens.push({ beforeTokenIndex: idx + 1, punct: openingPunct });
      }
    }

    searchPos = tokenEnd;
  });

  return punctuationMap;
}
