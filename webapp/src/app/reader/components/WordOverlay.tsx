'use client';

import React, { useMemo } from 'react';
import { useHoverStore } from '@/store/hoverStore';
import type { SentenceTranslation, AlignmentGroup } from '@/types/translation';
import { checkConsecutive, extractPunctuation } from '@/lib/alignmentUtils';
import { wordOverlayConfig } from '@/config/wordOverlay';

interface WordOverlayProps {
  sentence: SentenceTranslation;
  paragraphIdx: number;
  sentenceIdx: number;
}

function WordOverlay({ sentence, paragraphIdx, sentenceIdx }: WordOverlayProps) {
  const { hoveredSource, hoveredTarget, setSourceHover } = useHoverStore();
  const { srcTokens, groqTokens, groqAlignments, azureAlignments } = sentence;

  // Memoize punctuation extraction
  const punctMap = useMemo(
    () => extractPunctuation(sentence.original, srcTokens),
    [sentence.original, srcTokens]
  );

  const key = `${paragraphIdx}-${sentenceIdx}`;

  // Build alignment lookups - memoized to avoid rebuilding on every render
  // Both alignments are sparse arrays with same group at multiple indices, so collect unique groups first
  const { alignmentByIdx, azureAlignmentBySourceIdx, azureAlignmentByTargetIdx } = useMemo(() => {
    // Build alignment lookup by source index (using groq for word-for-word display)
    const byIdx = new Map<number, AlignmentGroup>();
    const seenGroqGroupIds = new Set<number>();

    for (const group of groqAlignments) {
      if (group && !seenGroqGroupIds.has(group.groupId)) {
        seenGroqGroupIds.add(group.groupId);
        for (const idx of group.sourceWords) {
          byIdx.set(idx, group);
        }
      }
    }

    // Build azure alignment lookups (for cross-highlighting with translation column)
    const azureBySourceIdx = new Map<number, AlignmentGroup>();
    const azureByTargetIdx = new Map<number, AlignmentGroup>();
    const seenAzureGroupIds = new Set<number>();

    for (const group of azureAlignments) {
      if (group && !seenAzureGroupIds.has(group.groupId)) {
        seenAzureGroupIds.add(group.groupId);
        for (const srcIdx of group.sourceWords) {
          azureBySourceIdx.set(srcIdx, group);
        }
        for (const tgtIdx of group.targetWords) {
          azureByTargetIdx.set(tgtIdx, group);
        }
      }
    }

    return { alignmentByIdx: byIdx, azureAlignmentBySourceIdx: azureBySourceIdx, azureAlignmentByTargetIdx: azureByTargetIdx };
  }, [groqAlignments, azureAlignments]);

  // Check if a source word should be highlighted - ONLY uses Azure alignments for consistency with T4T
  const isSourceHighlighted = (srcIdx: number): boolean => {
    // Highlight if this source is hovered
    if (hoveredSource?.key === key && hoveredSource.wordIdx === srcIdx) return true;

    // Highlight if another source word in the same AZURE alignment group is hovered
    if (hoveredSource?.key === key) {
      const thisAzureGroup = azureAlignmentBySourceIdx.get(srcIdx);
      const hoveredAzureGroup = azureAlignmentBySourceIdx.get(hoveredSource.wordIdx);
      if (thisAzureGroup && hoveredAzureGroup && thisAzureGroup === hoveredAzureGroup) return true;
    }

    // Highlight if a target word in the same AZURE alignment group is hovered
    if (hoveredTarget?.key === key) {
      const hoveredTargetGroup = azureAlignmentByTargetIdx.get(hoveredTarget.wordIdx);
      if (hoveredTargetGroup && hoveredTargetGroup.sourceWords.includes(srcIdx)) return true;
    }

    return false;
  };

  const elements: React.ReactNode[] = [];

  // Add punctuation before first token
  if (punctMap.beforeFirst) {
    elements.push(
      <span key="before">
        {punctMap.beforeFirst}
      </span>
    );
  }

  let i = 0;
  while (i < srcTokens.length) {
    const group = alignmentByIdx.get(i);

    // Check if this is the start of a consecutive group
    let isConsecutiveGroupStart = false;
    if (group && group.sourceWords.length > 1) {
      if (checkConsecutive(group.sourceWords) && group.sourceWords[0] === i) {
        isConsecutiveGroupStart = true;
      }
    }

    if (isConsecutiveGroupStart && group) {
      // Render consecutive group - each word has its own hover handler for accurate Azure-based highlighting
      const indices = group.sourceWords;
      const translationText = group.targetWords.map(ti => groqTokens[ti]).join(' ');

      elements.push(
        <span
          key={`group-${i}`}
          className="relative inline-block text-center"
        >
          <span>
            {indices.map((idx, groupIdx) => {
              // Check highlighting for each word individually based on Azure alignments
              const wordHighlighted = isSourceHighlighted(idx);
              return (
                <span
                  key={idx}
                  className="cursor-pointer"
                  onMouseEnter={() => setSourceHover(paragraphIdx, sentenceIdx, idx)}
                  onMouseLeave={() => setSourceHover(paragraphIdx, sentenceIdx, null)}
                >
                  <span className={`font-medium transition-all duration-150 ${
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
            style={{ top: wordOverlayConfig.translationTop, fontSize: wordOverlayConfig.translationFontSize }}
          >{translationText}</span>
        </span>
      );

      i = indices[indices.length - 1] + 1;
    } else {
      // Render individual word
      const translationText = group
        ? group.targetWords.map(ti => groqTokens[ti]).join(' ')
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
          <span className={`font-medium transition-all duration-150 ${
            highlighted
              ? 'underline decoration-2 decoration-purple-400/80 dark:decoration-purple-500/90'
              : ''
          }`}>
            {srcTokens[i]}{punct}
          </span>
          <span
            className="absolute left-0 right-0 text-base-content/50 dark:text-base-content/40 whitespace-nowrap"
            style={{ top: wordOverlayConfig.translationTop, fontSize: wordOverlayConfig.translationFontSize }}
          >
            {translationText}
          </span>
        </span>
      );

      i++;
    }

    // Add space between words
    if (i < srcTokens.length) {
      elements.push(<span key={`space-${i}`}> </span>);
    }
  }

  return <>{elements}</>;
}

export default React.memo(WordOverlay);
