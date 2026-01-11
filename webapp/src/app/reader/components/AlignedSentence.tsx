'use client';

import { useHoverStore } from '@/store/hoverStore';
import type { SentenceTranslation, AlignmentGroup } from '@/types/translation';
import { extractPunctuation } from '@/lib/alignmentUtils';
import { useMemo } from 'react';

interface AlignedSentenceProps {
  sentence: SentenceTranslation;
  paragraphIdx: number;
  sentenceIdx: number;
  side: 'original' | 'translation';
}

export default function AlignedSentence({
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

  // Build alignment lookup
  const alignmentBySourceIdx = new Map<number, AlignmentGroup>();
  const alignmentByTargetIdx = new Map<number, AlignmentGroup>();
  const targetToSourceMap = new Map<number, number[]>();

  azureAlignments.forEach(group => {
    group.sourceWords.forEach(srcIdx => {
      alignmentBySourceIdx.set(srcIdx, group);
    });
    group.targetWords.forEach(tgtIdx => {
      alignmentByTargetIdx.set(tgtIdx, group);
      if (!targetToSourceMap.has(tgtIdx)) {
        targetToSourceMap.set(tgtIdx, []);
      }
      const sources = targetToSourceMap.get(tgtIdx)!;
      group.sourceWords.forEach(srcIdx => {
        if (!sources.includes(srcIdx)) sources.push(srcIdx);
      });
    });
  });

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

    // Highlight if a target word that aligns to this source is hovered
    if (hoveredTarget?.key === key) {
      const sourceIndices = targetToSourceMap.get(hoveredTarget.wordIdx) || [];
      if (sourceIndices.includes(srcIdx)) return true;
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
