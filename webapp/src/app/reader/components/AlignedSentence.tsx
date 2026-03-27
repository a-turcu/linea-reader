'use client';

import React, { useMemo, useCallback } from 'react';
import { useHoverStore } from '@/store/hoverStore';
import { useDefinitionStore } from '@/store/definitionStore';
import type { SentenceTranslation, AlignmentGroup } from '@/types/translation';
import {
  extractPunctuation,
  getHighlightIntensity,
  getHighlightClass,
  HighlightIntensity
} from '@/lib/alignmentUtils';
import { useVocabularyStore } from '@/store/vocabularyStore';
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
  const getWordOpacity = useVocabularyStore(s => s.getWordOpacity);
  const retentionCache = useVocabularyStore(s => s.retentionCache);
  const pageUnknownRatio = useVocabularyStore(s => s.pageUnknownRatio);
  // Subscribe to lookup count so we re-render when vocabulary knowledge changes.
  // getWordOpacity is a stable method reference — without this, React.memo prevents re-renders.
  const _lookupVersion = useVocabularyStore(s => s.lookedUpThisSession.size);
  const { onMouseEnter: onHoverEnter, onMouseLeave: onHoverLeave, suppressHover } = useHoverSignal(sourceLang);
  const { original, t4t, srcTokens, t4tTokens, t4tAlignments } = sentence;

  // Extract punctuation from original texts to restore in display
  const srcPunctuation = useMemo(() => extractPunctuation(original, srcTokens), [original, srcTokens]);
  const tgtPunctuation = useMemo(() => extractPunctuation(t4t, t4tTokens), [t4t, t4tTokens]);

  const key = `${paragraphIdx}-${sentenceIdx}`;

  // Build alignment lookups - memoized to avoid rebuilding on every render
  // Collect unique groups first (t4tAlignments is a sparse array with same group at multiple indices)
  // Returns empty maps if alignments are null (not yet computed)
  const { alignmentBySourceIdx, alignmentByTargetIdx } = useMemo(() => {
    const bySourceIdx = new Map<number, AlignmentGroup>();
    const byTargetIdx = new Map<number, AlignmentGroup>();

    // Handle null alignments (translation complete, alignment pending)
    if (!t4tAlignments) {
      return { alignmentBySourceIdx: bySourceIdx, alignmentByTargetIdx: byTargetIdx };
    }

    // Collect unique groups (avoid processing same group multiple times)
    const seenGroupIds = new Set<number>();
    const uniqueGroups: AlignmentGroup[] = [];

    for (const group of t4tAlignments) {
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
  }, [t4tAlignments]);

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

    // Check if another source word in the same group is hovered (idiom grouping)
    if (hoveredSource?.key === key) {
      const hoveredGroup = alignmentBySourceIdx.get(hoveredSource.wordIdx);
      if (hoveredGroup && hoveredGroup.sourceWords.includes(srcIdx)) {
        return 'strong';
      }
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

  // Compute opacity for a translation-side token based on aligned source word knowledge.
  // For idiom groups, use the expression text as the lookup key.
  // Returns 1.0 (no fading) if no alignment data or no sourceLang.
  const getTranslationTokenOpacity = useCallback((tgtIdx: number): number => {
    if (!sourceLang || !t4tAlignments) return 1.0;
    const group = alignmentByTargetIdx.get(tgtIdx);
    if (!group) return 1.0;

    if (group.isIdiom) {
      // Expression: check expression-level knowledge
      const expressionText = group.sourceWords.map(i => srcTokens[i]).join(' ');
      return getWordOpacity(expressionText, sourceLang);
    }

    // Single word: use the first aligned source word's knowledge
    const srcIdx = group.sourceWords[0];
    if (srcIdx === undefined) return 1.0;
    return getWordOpacity(srcTokens[srcIdx], sourceLang);
  }, [alignmentByTargetIdx, srcTokens, sourceLang, t4tAlignments, getWordOpacity]);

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
          const hoverClass = hasAlignment ? 'hover:bg-base-300/30' : 'hover:bg-base-content/10 rounded-sm';
          // Unknown word tint: faint warm background on source words with R < 0.2
          // Disabled when >80% of page words are unknown (degenerate case)
          const tokenKey = `${token.toLowerCase()}_${sourceLang}`;
          const tokenR = retentionCache.get(tokenKey);
          const isUnknown = tokenR !== undefined ? tokenR < 0.2 : !retentionCache.has(tokenKey);
          const unknownTintClass = (isUnknown && pageUnknownRatio <= 0.8) ? 'bg-warning/10 rounded-sm' : '';
          return (
            <span key={idx}>
              {punctBefore}
              <span
                className={`cursor-pointer ${unknownTintClass} ${highlightClass || hoverClass}`}
                onMouseEnter={() => {
                  setSourceHover(paragraphIdx, sentenceIdx, idx);
                  onHoverEnter(token);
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
                    ? group.targetWords.map(i => t4tTokens[i]).join(' ')
                    : null;

                  useDefinitionStore.getState().requestDefinition({
                    sourceText,
                    alignedText,
                    sourceLang,
                    type: group?.isIdiom ? 'expression' : 'word',
                    sentenceContext: original,
                    sentenceTranslation: t4t,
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
        {t4tTokens.map((token, idx) => {
          const punctBefore = getTgtPunctBefore(idx);
          const punctAfter = getTgtPunctAfter(idx);
          const isLast = idx === t4tTokens.length - 1;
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
      {t4tTokens.map((token, idx) => {
        const punctBefore = getTgtPunctBefore(idx);
        const punctAfter = getTgtPunctAfter(idx);
        const isLast = idx === t4tTokens.length - 1;
        const intensity = getTargetHighlightIntensity(idx);
        const highlightClass = getHighlightClass(intensity);
        const hasAlignment = alignmentByTargetIdx.has(idx);
        // Grey hover for words with no alignment, normal hover for aligned words
        const hoverClass = hasAlignment ? 'hover:bg-base-300/30' : 'hover:bg-base-content/10 rounded-sm';
        const opacity = getTranslationTokenOpacity(idx);
        return (
          <span key={idx}>
            {punctBefore}
            <span
              className={`cursor-pointer transition-opacity duration-500 ease-in-out ${highlightClass || hoverClass}`}
              style={opacity < 1 ? { opacity } : undefined}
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
