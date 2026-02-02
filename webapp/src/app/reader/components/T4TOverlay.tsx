'use client';

import React, { useMemo } from 'react';
import { useHoverStore } from '@/store/hoverStore';
import type { SentenceTranslation, AlignmentGroup } from '@/types/translation';
import { checkConsecutive, extractPunctuation } from '@/lib/alignmentUtils';
// Overlay styling constants
const overlayConfig = {
  translationTop: '-1.2em',
  translationFontSize: '0.7em',
};

interface T4TOverlayProps {
  sentence: SentenceTranslation;
  paragraphIdx: number;
  sentenceIdx: number;
}

/**
 * Shows T4T (thought-for-thought) translations above each source word.
 * Uses azure alignments/tokens.
 */
function T4TOverlay({ sentence, paragraphIdx, sentenceIdx }: T4TOverlayProps) {
  const { hoveredSource, hoveredTarget, setSourceHover } = useHoverStore();
  const { srcTokens, azureTokens, azureAlignments } = sentence;

  const punctMap = useMemo(
    () => extractPunctuation(sentence.original, srcTokens),
    [sentence.original, srcTokens]
  );

  const key = `${paragraphIdx}-${sentenceIdx}`;

  // Build azure alignment lookups
  const { alignmentBySourceIdx, alignmentByTargetIdx } = useMemo(() => {
    const bySourceIdx = new Map<number, AlignmentGroup>();
    const byTargetIdx = new Map<number, AlignmentGroup>();

    // Handle null alignments (translation complete, alignment pending)
    if (!azureAlignments) {
      return { alignmentBySourceIdx: bySourceIdx, alignmentByTargetIdx: byTargetIdx };
    }

    const seenGroupIds = new Set<number>();

    for (const group of azureAlignments) {
      if (group && !seenGroupIds.has(group.groupId)) {
        seenGroupIds.add(group.groupId);
        for (const srcIdx of group.sourceWords) {
          bySourceIdx.set(srcIdx, group);
        }
        for (const tgtIdx of group.targetWords) {
          byTargetIdx.set(tgtIdx, group);
        }
      }
    }

    return { alignmentBySourceIdx: bySourceIdx, alignmentByTargetIdx: byTargetIdx };
  }, [azureAlignments]);

  const isSourceHighlighted = (srcIdx: number): boolean => {
    if (hoveredSource?.key === key && hoveredSource.wordIdx === srcIdx) return true;

    if (hoveredSource?.key === key) {
      const thisGroup = alignmentBySourceIdx.get(srcIdx);
      const hoveredGroup = alignmentBySourceIdx.get(hoveredSource.wordIdx);
      if (thisGroup && hoveredGroup && thisGroup === hoveredGroup) return true;
    }

    if (hoveredTarget?.key === key) {
      const hoveredTargetGroup = alignmentByTargetIdx.get(hoveredTarget.wordIdx);
      if (hoveredTargetGroup && hoveredTargetGroup.sourceWords.includes(srcIdx)) return true;
    }

    return false;
  };

  const elements: React.ReactNode[] = [];

  if (punctMap.beforeFirst) {
    elements.push(
      <span key="before">
        {punctMap.beforeFirst}
      </span>
    );
  }

  let i = 0;
  while (i < srcTokens.length) {
    const group = alignmentBySourceIdx.get(i);

    // Check if this is the start of a consecutive group
    let isConsecutiveGroupStart = false;
    if (group && group.sourceWords.length > 1) {
      if (checkConsecutive(group.sourceWords) && group.sourceWords[0] === i) {
        isConsecutiveGroupStart = true;
      }
    }

    if (isConsecutiveGroupStart && group) {
      const indices = group.sourceWords;
      const translationText = group.targetWords.map(ti => azureTokens[ti]).join(' ');

      elements.push(
        <span
          key={`group-${i}`}
          className="relative inline-block text-center"
        >
          <span>
            {indices.map((idx, groupIdx) => {
              const wordHighlighted = isSourceHighlighted(idx);
              return (
                <span
                  key={idx}
                  className="cursor-pointer"
                  onMouseEnter={() => setSourceHover(paragraphIdx, sentenceIdx, idx)}
                  onMouseLeave={() => setSourceHover(paragraphIdx, sentenceIdx, null)}
                >
                  <span className={`font-medium ${
                    wordHighlighted
                      ? 'underline decoration-2 decoration-purple-400/80 dark:decoration-purple-500/90'
                      : ''
                  }`}>{srcTokens[idx]}</span>
                  {punctMap.afterTokens.find(p => p.afterTokenIndex === idx)?.punct || ''}
                  {groupIdx < indices.length - 1 ? ' ' : ''}
                </span>
              );
            })}
          </span>
          <span
            className="absolute left-0 right-0 text-base-content/50 dark:text-base-content/40 whitespace-nowrap"
            style={{ top: overlayConfig.translationTop, fontSize: overlayConfig.translationFontSize }}
          >{translationText}</span>
        </span>
      );

      i = indices[indices.length - 1] + 1;
    } else {
      const translationText = group
        ? group.targetWords.map(ti => azureTokens[ti]).join(' ')
        : '-';
      const highlighted = isSourceHighlighted(i);
      const currentIdx = i;
      const punct = punctMap.afterTokens.find(p => p.afterTokenIndex === i)?.punct || '';

      elements.push(
        <span
          key={`word-${i}`}
          className="relative inline-block text-center cursor-pointer"
          onMouseEnter={() => setSourceHover(paragraphIdx, sentenceIdx, currentIdx)}
          onMouseLeave={() => setSourceHover(paragraphIdx, sentenceIdx, null)}
        >
          <span className={`font-medium ${
            highlighted
              ? 'underline decoration-2 decoration-purple-400/80 dark:decoration-purple-500/90'
              : ''
          }`}>
            {srcTokens[i]}{punct}
          </span>
          <span
            className="absolute left-0 right-0 text-base-content/50 dark:text-base-content/40 whitespace-nowrap"
            style={{ top: overlayConfig.translationTop, fontSize: overlayConfig.translationFontSize }}
          >
            {translationText}
          </span>
        </span>
      );

      i++;
    }

    if (i < srcTokens.length) {
      elements.push(<span key={`space-${i}`}> </span>);
    }
  }

  return <>{elements}</>;
}

export default React.memo(T4TOverlay);
