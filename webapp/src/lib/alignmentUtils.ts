/**
 * Alignment utilities
 * Ported from extension/utils/simalignClient.js
 */

import { AlignmentGroup, RawAlignment, GradedPair, AlignmentPairInfo } from '@/types/translation';

export type HighlightIntensity = 'strong' | 'weak' | 'none';

/**
 * Get highlight intensity from gap-based confidence.
 * - confident (large gap) → strong highlight
 * - uncertain (small gap) → weak highlight (warns learner this might be wrong)
 */
export function getHighlightIntensity(isConfident: boolean): HighlightIntensity {
  return isConfident ? 'strong' : 'weak';
}

/**
 * Get Tailwind CSS classes for highlight intensity (background-based)
 */
export function getHighlightClass(intensity: HighlightIntensity): string {
  switch (intensity) {
    case 'strong':
      return 'bg-purple-300/60 dark:bg-purple-500/50 rounded-sm';
    case 'weak':
      return 'bg-yellow-200/60 dark:bg-yellow-500/40 rounded-sm';  // Yellow for uncertain
    default:
      return '';
  }
}

/**
 * Convert raw SimAlign alignments to alignment groups for rendering.
 *
 * Each source word gets its OWN alignment group with its direct targets.
 * NO Union-Find grouping - this prevents cascade highlighting where
 * hovering one word highlights an entire sentence.
 *
 * Graded alignment info uses gap-based confidence:
 * - confident=true (gap >= 0.05) → strong highlight (purple)
 * - confident=false (gap < 0.05) → weak highlight (yellow, warns learner)
 */
export function convertSimAlignToGroups(
  simalignResult: RawAlignment,
  sourceTokens: string[],
  targetTokens: string[]
): AlignmentGroup[] {
  const { fwd = [], primary = [], graded = [] } = simalignResult;

  // Single highlight color for all alignment groups
  const highlightColor = 'rgba(139, 107, 183, 0.3)'; // Purple highlight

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

  // Create one alignment group per source word (NO merging)
  const groups: AlignmentGroup[] = [];
  let groupId = 0;

  for (const [srcIdx, targets] of sourceToTargets.entries()) {
    const allTargets = new Set(targets);

    // Build pairInfo map for this source word
    const pairInfo = new Map<string, AlignmentPairInfo>();
    for (const tgtIdx of allTargets) {
      const key = `${srcIdx}-${tgtIdx}`;
      const info = gradedInfo.get(key);
      if (info !== undefined) {
        pairInfo.set(key, info);
      }
    }

    const group: AlignmentGroup = {
      sourceWords: [srcIdx],  // Only this source word
      targetWords: Array.from(allTargets).sort((a, b) => a - b),
      groupId: groupId++,
      color: highlightColor,
      pairInfo
    };

    groups[srcIdx] = group;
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
    .replace(/[\u201C\u201D\u201E\u201F\u00AB\u00BB]/g, '"');
}

const normalizeForMatching = normalizeQuotes;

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
