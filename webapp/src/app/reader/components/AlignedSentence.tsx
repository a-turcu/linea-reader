'use client';

import React, { useMemo, useCallback } from 'react';
import { useHoverStore } from '@/store/hoverStore';
import type { SentenceTranslation, AlignmentGroup } from '@/types/translation';
import { extractPunctuation } from '@/lib/alignmentUtils';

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
  const { alignmentBySourceIdx, alignmentByTargetIdx } = useMemo(() => {
    const bySourceIdx = new Map<number, AlignmentGroup>();
    const byTargetIdx = new Map<number, AlignmentGroup>();

    // Collect unique groups (avoid processing same group multiple times)
    const seenGroupIds = new Set<number>();
    const uniqueGroups: AlignmentGroup[] = [];

    for (const group of azureAlignments) {
      if (group && !seenGroupIds.has(group.groupId)) {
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

  // Check if a source word should be highlighted
  const isSourceHighlighted = (srcIdx: number): boolean => {
    // Highlight if this source is hovered
    if (hoveredSource?.key === key && hoveredSource.wordIdx === srcIdx) return true;

    // Highlight if another source word in the same alignment group is hovered
    if (hoveredSource?.key === key) {
      const thisGroup = alignmentBySourceIdx.get(srcIdx);
      const hoveredGroup = alignmentBySourceIdx.get(hoveredSource.wordIdx);
      if (thisGroup && hoveredGroup && thisGroup === hoveredGroup) return true;
    }

    // Highlight if a target word in the same alignment group is hovered
    // Use the alignment group to get ALL source words, not just direct mapping
    if (hoveredTarget?.key === key) {
      const hoveredTargetGroup = alignmentByTargetIdx.get(hoveredTarget.wordIdx);
      if (hoveredTargetGroup && hoveredTargetGroup.sourceWords.includes(srcIdx)) return true;
    }

    return false;
  };

  // Check if a target word should be highlighted
  const isTargetHighlighted = (tgtIdx: number): boolean => {
    // Highlight if this target is hovered
    if (hoveredTarget?.key === key && hoveredTarget.wordIdx === tgtIdx) return true;

    // Highlight if another target word in the same alignment group is hovered
    if (hoveredTarget?.key === key) {
      const thisGroup = alignmentByTargetIdx.get(tgtIdx);
      const hoveredGroup = alignmentByTargetIdx.get(hoveredTarget.wordIdx);
      if (thisGroup && hoveredGroup && thisGroup === hoveredGroup) return true;
    }

    // Highlight if a source word that aligns to this target is hovered
    if (hoveredSource?.key === key) {
      const group = alignmentBySourceIdx.get(hoveredSource.wordIdx);
      if (group && group.targetWords.includes(tgtIdx)) return true;
    }

    return false;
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
          return (
            <span key={idx}>
              {punctBefore}
              <span
                className={`cursor-pointer transition-all duration-150 ${
                  isSourceHighlighted(idx)
                    ? 'border-b-2 border-purple-400/80 dark:border-purple-500/90 bg-purple-400/10 dark:bg-purple-500/15'
                    : 'hover:bg-base-300/30'
                }`}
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
        return (
          <span key={idx}>
            {punctBefore}
            <span
              className={`cursor-pointer transition-all duration-150 ${
                isTargetHighlighted(idx)
                  ? 'border-b-2 border-purple-400/80 dark:border-purple-500/90'
                  : 'hover:bg-base-300/30'
              }`}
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
