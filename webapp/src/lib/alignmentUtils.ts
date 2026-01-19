/**
 * Alignment utilities
 * Ported from extension/utils/simalignClient.js
 */

import { AlignmentGroup, RawAlignment } from '@/types/translation';

/**
 * Convert raw SimAlign alignments to alignment groups for rendering
 * Uses reverse alignments as primary (allows many-to-one)
 * Uses forward alignments as fallback for unaligned source words
 * Groups source words together when they share overlapping target words
 *
 * This implements the Union-Find algorithm to merge overlapping alignments.
 */
export function convertSimAlignToGroups(
  simalignResult: RawAlignment,
  sourceTokens: string[],
  targetTokens: string[]
): AlignmentGroup[] {
  const { fwd = [], rev = [] } = simalignResult;

  // Single highlight color for all alignment groups
  const highlightColor = 'rgba(139, 107, 183, 0.3)'; // Purple highlight

  // Build reverse alignment map: source_idx -> Set<target_indices>
  // In rev: each target picks its best source, so we need to invert
  const sourceToTargets = new Map<number, Set<number>>();

  for (const [srcIdx, tgtIdx] of rev) {
    if (!sourceToTargets.has(srcIdx)) {
      sourceToTargets.set(srcIdx, new Set());
    }
    sourceToTargets.get(srcIdx)!.add(tgtIdx);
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
  const parent = new Map<number, number>();

  // Initialize each source as its own parent
  for (const srcIdx of sourceToTargets.keys()) {
    parent.set(srcIdx, srcIdx);
  }

  // Find with path compression
  function find(x: number): number {
    if (parent.get(x) !== x) {
      parent.set(x, find(parent.get(x)!));
    }
    return parent.get(x)!;
  }

  // Union two sources into the same group
  function union(x: number, y: number): void {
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
  const targetToSources = new Map<number, number[]>();
  for (const [srcIdx, targets] of sourceToTargets.entries()) {
    for (const tgtIdx of targets) {
      if (!targetToSources.has(tgtIdx)) {
        targetToSources.set(tgtIdx, []);
      }
      targetToSources.get(tgtIdx)!.push(srcIdx);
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
  const rootToSources = new Map<number, number[]>();
  for (const srcIdx of sourceToTargets.keys()) {
    const root = find(srcIdx);
    if (!rootToSources.has(root)) {
      rootToSources.set(root, []);
    }
    rootToSources.get(root)!.push(srcIdx);
  }

  // Create merged alignment groups
  const mergedGroups: AlignmentGroup[] = [];
  for (const sources of rootToSources.values()) {
    // Merge all targets from all sources in this group
    const allTargets = new Set<number>();
    for (const srcIdx of sources) {
      for (const tgtIdx of sourceToTargets.get(srcIdx)!) {
        allTargets.add(tgtIdx);
      }
    }

    mergedGroups.push({
      sourceWords: sources.sort((a, b) => a - b),
      targetWords: Array.from(allTargets).sort((a, b) => a - b),
      groupId: -1, // Will be assigned below
      color: highlightColor
    });
  }

  // Sort groups by first source index for consistent ordering
  mergedGroups.sort((a, b) => a.sourceWords[0] - b.sourceWords[0]);

  // Assign group IDs and build sparse array indexed by source position
  const groups: AlignmentGroup[] = [];
  mergedGroups.forEach((group, groupIndex) => {
    group.groupId = groupIndex;
    // Store the same group reference for each source word in the group
    for (const srcIdx of group.sourceWords) {
      groups[srcIdx] = group;
    }
  });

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
function normalizeForMatching(str: string): string {
  return str
    .replace(/[\u2018\u2019\u201A\u201B\u2032\u2035`]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F\u00AB\u00BB]/g, '"');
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

  if (tokens.length === 0) return punctuationMap;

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
