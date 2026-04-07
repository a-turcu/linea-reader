'use client';

import React, { useMemo } from 'react';
import { useHoverStore } from '@/store/hoverStore';
import { useDefinitionStore } from '@/store/definitionStore';
import type { SentenceTranslation, AlignmentGroup } from '@/types/translation';
import {
  extractPunctuation,
  getHighlightClass,
  HighlightIntensity
} from '@/lib/alignmentUtils';
import { useHoverSignal } from '@/app/reader/hooks/useHoverSignal';

interface AlignedSentenceProps {
  sentence: SentenceTranslation;
  paragraphIdx: number;
  sentenceIdx: number;
  side: 'original' | 'translation';
  blurred?: boolean;
  sourceLang?: string;
}

function AlignedSentence({
  sentence,
  paragraphIdx,
  sentenceIdx,
  side,
  blurred = false,
  sourceLang,
}: AlignedSentenceProps) {
  const { hoveredSource, hoveredTarget, setSourceHover, setTargetHover } = useHoverStore();
  const lookedUpWords = useDefinitionStore(s => s.lookedUpWords);
  const { onMouseEnter: onHoverEnter, onMouseLeave: onHoverLeave, suppressHover } = useHoverSignal(sourceLang);
  const { original, translation, srcTokens, translationTokens, alignments } = sentence;

  // If tokens are missing, fall back to plain text
  if (!srcTokens && side === 'original') return <span>{original}</span>;
  if (!translationTokens && side !== 'original') return <span>{translation}</span>;

  // Extract punctuation from original texts to restore in display
  const srcPunctuation = useMemo(() => extractPunctuation(original, srcTokens), [original, srcTokens]);
  const tgtPunctuation = useMemo(() => extractPunctuation(translation, translationTokens), [translation, translationTokens]);

  const key = `${paragraphIdx}-${sentenceIdx}`;

  // Build alignment lookups - memoized to avoid rebuilding on every render
  // Collect unique groups first (alignments is a sparse array with same group at multiple indices)
  // Returns empty maps if alignments are null (not yet computed)
  const { alignmentBySourceIdx, alignmentByTargetIdx } = useMemo(() => {
    const bySourceIdx = new Map<number, AlignmentGroup>();
    const byTargetIdx = new Map<number, AlignmentGroup>();

    // Handle null alignments (translation complete, alignment pending)
    if (!alignments) {
      return { alignmentBySourceIdx: bySourceIdx, alignmentByTargetIdx: byTargetIdx };
    }

    // Collect unique groups (avoid processing same group multiple times)
    const seenGroupIds = new Set<number>();
    const uniqueGroups: AlignmentGroup[] = [];

    for (const group of alignments) {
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
  }, [alignments]);

  // Get highlight intensity for a source word
  const getSourceHighlightIntensity = (srcIdx: number): HighlightIntensity => {
    if (!alignmentBySourceIdx.has(srcIdx)) return 'none';

    // Direct hover on this word
    if (hoveredSource?.key === key && hoveredSource.wordIdx === srcIdx) {
      return 'highlight';
    }

    // Another source word in the same group is hovered (idiom grouping)
    if (hoveredSource?.key === key) {
      const hoveredGroup = alignmentBySourceIdx.get(hoveredSource.wordIdx);
      if (hoveredGroup && hoveredGroup.sourceWords.includes(srcIdx)) {
        return 'highlight';
      }
    }

    // A target word in the same alignment group is hovered
    if (hoveredTarget?.key === key) {
      const hoveredTargetGroup = alignmentByTargetIdx.get(hoveredTarget.wordIdx);
      if (hoveredTargetGroup && hoveredTargetGroup.sourceWords.includes(srcIdx)) {
        return 'highlight';
      }
    }

    return 'none';
  };

  // Get highlight intensity for a target word
  const getTargetHighlightIntensity = (tgtIdx: number): HighlightIntensity => {
    if (!alignmentByTargetIdx.has(tgtIdx)) return 'none';

    // Direct hover on this word
    if (hoveredTarget?.key === key && hoveredTarget.wordIdx === tgtIdx) {
      return 'highlight';
    }

    // Another target word in the same group is hovered
    if (hoveredTarget?.key === key) {
      const hoveredGroup = alignmentByTargetIdx.get(hoveredTarget.wordIdx);
      if (hoveredGroup && hoveredGroup.targetWords.includes(tgtIdx)) {
        return 'highlight';
      }
    }

    // A source word that aligns to this target is hovered
    if (hoveredSource?.key === key) {
      const group = alignmentBySourceIdx.get(hoveredSource.wordIdx);
      if (group && group.targetWords.includes(tgtIdx)) {
        return 'highlight';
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
          const hoverClass = hasAlignment ? 'hover:bg-base-300/30' : 'hover:bg-base-content/10 rounded-sm';
          return (
            <span key={idx}>
              {punctBefore}
              <span
                className={`cursor-pointer ${highlightClass || hoverClass}`}
                onMouseEnter={() => {
                  setSourceHover(paragraphIdx, sentenceIdx, idx);
                  const group = alignmentBySourceIdx.get(idx);
                  const alignedTranslation = group
                    ? group.targetWords.map(i => translationTokens[i]).join(' ')
                    : undefined;
                  onHoverEnter(token, original, alignedTranslation);
                }}
                onMouseLeave={() => {
                  setSourceHover(paragraphIdx, sentenceIdx, null);
                  onHoverLeave();
                }}
                onClick={() => {
                  if (!sourceLang) return;
                  suppressHover();
                  const group = alignmentBySourceIdx.get(idx);

                  const sourceText = group?.isIdiom
                    ? group.sourceWords.map(i => srcTokens[i]).join(' ')
                    : srcTokens[idx];
                  const alignedText = group
                    ? group.targetWords.map(i => translationTokens[i]).join(' ')
                    : null;

                  useDefinitionStore.getState().requestDefinition({
                    sourceText,
                    alignedText,
                    sourceLang,
                    type: group?.isIdiom ? 'expression' : 'word',
                    sentenceContext: original,
                    sentenceTranslation: translation,
                  }, {
                    paragraphIdx,
                    sentenceIdx,
                    tokenIndices: group?.isIdiom ? group.sourceWords : [idx],
                  });
                }}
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
  if (blurred) {
    // Blurred mode: per-word blur, unblur aligned words on source hover, no hover events
    return (
      <span className="inline select-none">
        {tgtPunctuation.beforeFirst && <span className="blur-[4px]">{tgtPunctuation.beforeFirst}</span>}
        {translationTokens.map((token, idx) => {
          const punctBefore = getTgtPunctBefore(idx);
          const punctAfter = getTgtPunctAfter(idx);
          const isLast = idx === translationTokens.length - 1;
          const isRevealed = hoveredSource?.key === key &&
            alignmentBySourceIdx.get(hoveredSource.wordIdx)?.targetWords.includes(idx);
          const revealHighlight = isRevealed ? getHighlightClass(getTargetHighlightIntensity(idx)) : '';
          return (
            <span key={idx}>
              <span className={`transition-[filter] duration-200 ${isRevealed ? revealHighlight : 'blur-[4px]'}`}>
                {punctBefore}{token}{punctAfter}
              </span>
              {!isLast && ' '}
            </span>
          );
        })}
      </span>
    );
  }

  return (
    <span className="inline">
      {tgtPunctuation.beforeFirst && <span>{tgtPunctuation.beforeFirst}</span>}
      {translationTokens.map((token, idx) => {
        const punctBefore = getTgtPunctBefore(idx);
        const punctAfter = getTgtPunctAfter(idx);
        const isLast = idx === translationTokens.length - 1;
        const intensity = getTargetHighlightIntensity(idx);
        const highlightClass = getHighlightClass(intensity);
        const hasAlignment = alignmentByTargetIdx.has(idx);
        const hoverClass = hasAlignment ? 'hover:bg-base-300/30' : 'hover:bg-base-content/10 rounded-sm';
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
