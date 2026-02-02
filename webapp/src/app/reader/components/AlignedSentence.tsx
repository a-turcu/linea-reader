'use client';

import React, { useMemo, useCallback } from 'react';
import { useHoverStore } from '@/store/hoverStore';
import type { SentenceTranslation, AlignmentGroup } from '@/types/translation';
import {
  extractPunctuation,
  getHighlightIntensity,
  getHighlightClass,
  HighlightIntensity
} from '@/lib/alignmentUtils';

interface AlignedSentenceProps {
  sentence: SentenceTranslation;
  paragraphIdx: number;
  sentenceIdx: number;
  side: 'original' | 'translation';
}

function AlignedSentence({
  sentence,
  paragraphIdx,
  sentenceIdx,
  side
}: AlignedSentenceProps) {
  const { hoveredSource, hoveredTarget, setSourceHover, setTargetHover } = useHoverStore();
  const { original, azure, srcTokens, azureTokens, azureAlignments } = sentence;

  // Extract punctuation from original texts to restore in display
  const srcPunctuation = useMemo(() => extractPunctuation(original, srcTokens), [original, srcTokens]);
  const tgtPunctuation = useMemo(() => extractPunctuation(azure, azureTokens), [azure, azureTokens]);

  const key = `${paragraphIdx}-${sentenceIdx}`;

  // Build alignment lookups - memoized to avoid rebuilding on every render
  // Collect unique groups first (azureAlignments is a sparse array with same group at multiple indices)
  // Returns empty maps if alignments are null (not yet computed)
  const { alignmentBySourceIdx, alignmentByTargetIdx } = useMemo(() => {
    const bySourceIdx = new Map<number, AlignmentGroup>();
    const byTargetIdx = new Map<number, AlignmentGroup>();

    // Handle null alignments (translation complete, alignment pending)
    if (!azureAlignments) {
      return { alignmentBySourceIdx: bySourceIdx, alignmentByTargetIdx: byTargetIdx };
    }

    // Collect unique groups (avoid processing same group multiple times)
    const seenGroupIds = new Set<number>();
    const uniqueGroups: AlignmentGroup[] = [];

    for (const group of azureAlignments) {
      // Validate group has required fields and they're arrays (handles malformed cached data)
      if (group &&
          typeof group.groupId === 'number' &&
          !seenGroupIds.has(group.groupId) &&
          Array.isArray(group.sourceWords) &&
          Array.isArray(group.targetWords)) {
        seenGroupIds.add(group.groupId);
        uniqueGroups.push(group);
      }
    }

    // Build maps from unique groups
    for (const group of uniqueGroups) {
      // Map each source word to its group
      for (const srcIdx of group.sourceWords) {
        bySourceIdx.set(srcIdx, group);
      }
      // Map each target word to its group
      for (const tgtIdx of group.targetWords) {
        byTargetIdx.set(tgtIdx, group);
      }
    }

    return { alignmentBySourceIdx: bySourceIdx, alignmentByTargetIdx: byTargetIdx };
  }, [azureAlignments]);

  // Get highlight intensity for a source word (gap-based confidence)
  const getSourceHighlightIntensity = (srcIdx: number): HighlightIntensity => {
    // No highlight for words without alignment
    if (!alignmentBySourceIdx.has(srcIdx)) {
      return 'none';
    }

    // Direct hover on this word = always strong
    if (hoveredSource?.key === key && hoveredSource.wordIdx === srcIdx) {
      return 'strong';
    }

    // Check if a target word in the same alignment group is hovered
    if (hoveredTarget?.key === key) {
      const hoveredTargetGroup = alignmentByTargetIdx.get(hoveredTarget.wordIdx);
      if (hoveredTargetGroup && hoveredTargetGroup.sourceWords.includes(srcIdx)) {
        // Get info for this source->hovered target pair
        const pairKey = `${srcIdx}-${hoveredTarget.wordIdx}`;
        const info = hoveredTargetGroup.pairInfo?.get(pairKey);
        // Default to confident for backward compat or missing data
        return getHighlightIntensity(info?.confident ?? true);
      }
    }

    return 'none';
  };

  // Get highlight intensity for a target word (gap-based confidence)
  const getTargetHighlightIntensity = (tgtIdx: number): HighlightIntensity => {
    // No highlight for words without alignment
    if (!alignmentByTargetIdx.has(tgtIdx)) {
      return 'none';
    }

    // Direct hover on this word = always strong
    if (hoveredTarget?.key === key && hoveredTarget.wordIdx === tgtIdx) {
      return 'strong';
    }

    // Check if a source word that aligns to this target is hovered
    if (hoveredSource?.key === key) {
      const group = alignmentBySourceIdx.get(hoveredSource.wordIdx);
      if (group && group.targetWords.includes(tgtIdx)) {
        // Get info for hovered source -> this target pair
        const pairKey = `${hoveredSource.wordIdx}-${tgtIdx}`;
        const info = group.pairInfo?.get(pairKey);
        // Default to confident for backward compat or missing data
        return getHighlightIntensity(info?.confident ?? true);
      }
    }

    return 'none';
  };

  // Get punctuation after a specific token index
  const getSrcPunctAfter = (idx: number): string => {
    const found = srcPunctuation.afterTokens.find(p => p.afterTokenIndex === idx);
    return found?.punct || '';
  };

  const getTgtPunctAfter = (idx: number): string => {
    const found = tgtPunctuation.afterTokens.find(p => p.afterTokenIndex === idx);
    return found?.punct || '';
  };

  // Get punctuation before a specific token index (opening brackets, quotes, etc.)
  const getSrcPunctBefore = (idx: number): string => {
    const found = srcPunctuation.beforeTokens.find(p => p.beforeTokenIndex === idx);
    return found?.punct || '';
  };

  const getTgtPunctBefore = (idx: number): string => {
    const found = tgtPunctuation.beforeTokens.find(p => p.beforeTokenIndex === idx);
    return found?.punct || '';
  };

  if (side === 'original') {
    return (
      <span className="inline">
        {srcPunctuation.beforeFirst && <span>{srcPunctuation.beforeFirst}</span>}
        {srcTokens.map((token, idx) => {
          const punctBefore = getSrcPunctBefore(idx);
          const punctAfter = getSrcPunctAfter(idx);
          const isLast = idx === srcTokens.length - 1;
          const intensity = getSourceHighlightIntensity(idx);
          const highlightClass = getHighlightClass(intensity);
          const hasAlignment = alignmentBySourceIdx.has(idx);
          // Grey hover for words with no alignment, normal hover for aligned words
          const hoverClass = hasAlignment ? 'hover:bg-base-300/30' : 'hover:bg-gray-400/50 dark:hover:bg-gray-500/50 rounded-sm';
          return (
            <span key={idx}>
              {punctBefore}
              <span
                className={`cursor-pointer ${highlightClass || hoverClass}`}
                onMouseEnter={() => setSourceHover(paragraphIdx, sentenceIdx, idx)}
                onMouseLeave={() => setSourceHover(paragraphIdx, sentenceIdx, null)}
              >
                {token}
              </span>
              {punctAfter}{!isLast && ' '}
            </span>
          );
        })}
      </span>
    );
  }

  // Translation side
  return (
    <span className="inline">
      {tgtPunctuation.beforeFirst && <span>{tgtPunctuation.beforeFirst}</span>}
      {azureTokens.map((token, idx) => {
        const punctBefore = getTgtPunctBefore(idx);
        const punctAfter = getTgtPunctAfter(idx);
        const isLast = idx === azureTokens.length - 1;
        const intensity = getTargetHighlightIntensity(idx);
        const highlightClass = getHighlightClass(intensity);
        const hasAlignment = alignmentByTargetIdx.has(idx);
        // Grey hover for words with no alignment, normal hover for aligned words
        const hoverClass = hasAlignment ? 'hover:bg-base-300/30' : 'hover:bg-gray-400/50 dark:hover:bg-gray-500/50 rounded-sm';
        return (
          <span key={idx}>
            {punctBefore}
            <span
              className={`cursor-pointer ${highlightClass || hoverClass}`}
              onMouseEnter={() => setTargetHover(paragraphIdx, sentenceIdx, idx)}
              onMouseLeave={() => setTargetHover(paragraphIdx, sentenceIdx, null)}
            >
              {token}
            </span>
            {punctAfter}{!isLast && ' '}
          </span>
        );
      })}
    </span>
  );
}

export default React.memo(AlignedSentence);
