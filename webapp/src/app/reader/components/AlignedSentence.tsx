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
  const targetToSourceMap = new Map<number, number[]>();

  azureAlignments.forEach(group => {
    group.sourceWords.forEach(srcIdx => {
      alignmentBySourceIdx.set(srcIdx, group);
    });
    group.targetWords.forEach(tgtIdx => {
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

  if (side === 'original') {
    return (
      <span className="inline">
        {srcPunctuation.beforeFirst && <span>{srcPunctuation.beforeFirst}</span>}
        {srcTokens.map((token, idx) => {
          const punctAfter = getSrcPunctAfter(idx);
          const isLast = idx === srcTokens.length - 1;
          return (
            <span key={idx}>
              <span
                className={`cursor-pointer transition-all duration-150 ${
                  isSourceHighlighted(idx)
                    ? 'bg-purple-400/50 dark:bg-purple-600/50 rounded px-0.5 -mx-0.5'
                    : 'hover:bg-base-300/50 rounded'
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
        const punctAfter = getTgtPunctAfter(idx);
        const isLast = idx === azureTokens.length - 1;
        return (
          <span key={idx}>
            <span
              className={`cursor-pointer transition-all duration-150 ${
                isTargetHighlighted(idx)
                  ? 'bg-purple-400/50 dark:bg-purple-600/50 rounded px-0.5 -mx-0.5'
                  : 'hover:bg-base-300/50 rounded'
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
