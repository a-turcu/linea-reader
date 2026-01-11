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
  const { alignmentByIdx, targetToSourceMap } = useMemo(() => {
    // Build alignment lookup by source index (using groq for word-for-word display)
    const byIdx = new Map<number, AlignmentGroup>();
    groqAlignments.forEach(group => {
      group.sourceWords.forEach(idx => {
        byIdx.set(idx, group);
      });
    });

    // Build target-to-source map using AZURE alignments (for cross-highlighting with translation column)
    const tgtToSrcMap = new Map<number, number[]>();
    azureAlignments.forEach(group => {
      group.targetWords.forEach(tgtIdx => {
        if (!tgtToSrcMap.has(tgtIdx)) {
          tgtToSrcMap.set(tgtIdx, []);
        }
        const sources = tgtToSrcMap.get(tgtIdx)!;
        group.sourceWords.forEach(srcIdx => {
          if (!sources.includes(srcIdx)) sources.push(srcIdx);
        });
      });
    });

    return { alignmentByIdx: byIdx, targetToSourceMap: tgtToSrcMap };
  }, [groqAlignments, azureAlignments]);

  // Check if a source word should be highlighted
  const isSourceHighlighted = (srcIdx: number): boolean => {
    // Highlight if this source is hovered
    if (hoveredSource?.key === key && hoveredSource.wordIdx === srcIdx) return true;

    // Highlight if another source word in the same alignment group is hovered
    if (hoveredSource?.key === key) {
      const thisGroup = alignmentByIdx.get(srcIdx);
      const hoveredGroup = alignmentByIdx.get(hoveredSource.wordIdx);
      if (thisGroup && hoveredGroup && thisGroup === hoveredGroup) return true;
    }

    // Highlight if a target word that aligns to this source is hovered
    if (hoveredTarget?.key === key) {
      const sourceIndices = targetToSourceMap.get(hoveredTarget.wordIdx) || [];
      if (sourceIndices.includes(srcIdx)) return true;
    }

    return false;
  };

  // Check if any word in a group is highlighted
  const isGroupHighlighted = (sourceIndices: number[]): boolean => {
    return sourceIndices.some(idx => isSourceHighlighted(idx));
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
      // Render consecutive group
      const indices = group.sourceWords;
      const translationText = group.targetWords.map(ti => groqTokens[ti]).join(' ');
      const highlighted = isGroupHighlighted(indices);

      elements.push(
        <span
          key={`group-${i}`}
          className="relative inline-block text-center cursor-pointer"
          onMouseEnter={() => setSourceHover(paragraphIdx, sentenceIdx, indices[0])}
          onMouseLeave={() => setSourceHover(paragraphIdx, sentenceIdx, null)}
        >
          <span className={`transition-all duration-150 ${
            highlighted
              ? 'underline decoration-2 decoration-purple-400/80 dark:decoration-purple-500/90'
              : ''
          }`}>
            {indices.map((idx, groupIdx) => (
              <span key={idx}>
                <span className="font-medium">{srcTokens[idx]}</span>
                {punctMap.afterTokens.find(p => p.afterTokenIndex === idx)?.punct || ''}
                {groupIdx < indices.length - 1 ? ' ' : ''}
              </span>
            ))}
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
