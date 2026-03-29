'use client';

import React, { useRef, useState, useLayoutEffect, useEffect, useMemo, useCallback } from 'react';
import { useHoverStore } from '@/store/hoverStore';
import { useDefinitionStore } from '@/store/definitionStore';
import type { SentenceTranslation, AlignmentGroup } from '@/types/translation';
import {
  extractPunctuation,
  getHighlightIntensity,
  getHighlightClass,
  HighlightIntensity
} from '@/lib/alignmentUtils';

interface InterlinearSentenceProps {
  sentence: SentenceTranslation;
  paragraphIdx: number;
  sentenceIdx: number;
  blurred?: boolean;
  sourceLang?: string;
}

function InterlinearSentence({ sentence, paragraphIdx, sentenceIdx, blurred = false, sourceLang }: InterlinearSentenceProps) {
  const measureRef = useRef<HTMLDivElement>(null);
  const [sourceLineGroups, setSourceLineGroups] = useState<number[][] | null>(null);
  const { hoveredSource, hoveredTarget, setSourceHover, setTargetHover } = useHoverStore();
  const lookedUpWords = useDefinitionStore(s => s.lookedUpWords);

  const { srcTokens, t4tTokens, t4tAlignments, original, t4t } = sentence;
  const key = `${paragraphIdx}-${sentenceIdx}`;

  // Build alignment lookups (handles null alignments)
  const { alignmentBySourceIdx, alignmentByTargetIdx } = useMemo(() => {
    const bySourceIdx = new Map<number, AlignmentGroup>();
    const byTargetIdx = new Map<number, AlignmentGroup>();

    // Handle null alignments (translation complete, alignment pending)
    if (!t4tAlignments) {
      return { alignmentBySourceIdx: bySourceIdx, alignmentByTargetIdx: byTargetIdx };
    }

    const seenGroupIds = new Set<number>();

    for (const group of t4tAlignments) {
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
  }, [t4tAlignments]);

  // Punctuation
  const srcPunctuation = useMemo(() => extractPunctuation(original, srcTokens), [original, srcTokens]);
  const tgtPunctuation = useMemo(() => extractPunctuation(t4t, t4tTokens), [t4t, t4tTokens]);

  // Get highlight intensity for a source word (graded highlighting)
  const getSourceHighlightIntensity = (srcIdx: number): HighlightIntensity => {
    // No highlight for words without alignment
    if (!alignmentBySourceIdx.has(srcIdx)) {
      return 'none';
    }

    // Direct hover on this word = always highlight
    if (hoveredSource?.key === key && hoveredSource.wordIdx === srcIdx) {
      return 'highlight';
    }

    // Check if another source word in the same group is hovered (idiom grouping)
    if (hoveredSource?.key === key) {
      const hoveredGroup = alignmentBySourceIdx.get(hoveredSource.wordIdx);
      if (hoveredGroup && hoveredGroup.sourceWords.includes(srcIdx)) {
        return 'highlight';
      }
    }

    // Check if a target word in the same alignment group is hovered
    if (hoveredTarget?.key === key) {
      const hoveredTargetGroup = alignmentByTargetIdx.get(hoveredTarget.wordIdx);
      if (hoveredTargetGroup && hoveredTargetGroup.sourceWords.includes(srcIdx)) {
        // Get info for this source->hovered target pair
        const pairKey = `${srcIdx}-${hoveredTarget.wordIdx}`;
        const info = hoveredTargetGroup.pairInfo?.get(pairKey);
        // Default to strong for backward compat or missing data
        return getHighlightIntensity(info?.confident ?? true);
      }
    }

    return 'none';
  };

  // Get highlight intensity for a target word (graded highlighting)
  const getTargetHighlightIntensity = (tgtIdx: number): HighlightIntensity => {
    // No highlight for words without alignment
    if (!alignmentByTargetIdx.has(tgtIdx)) {
      return 'none';
    }

    // Direct hover on this word = always highlight
    if (hoveredTarget?.key === key && hoveredTarget.wordIdx === tgtIdx) {
      return 'highlight';
    }

    // Check if a source word that aligns to this target is hovered
    if (hoveredSource?.key === key) {
      const group = alignmentBySourceIdx.get(hoveredSource.wordIdx);
      if (group && group.targetWords.includes(tgtIdx)) {
        // Get info for hovered source -> this target pair
        const pairKey = `${hoveredSource.wordIdx}-${tgtIdx}`;
        const info = group.pairInfo?.get(pairKey);
        // Default to strong for backward compat or missing data
        return getHighlightIntensity(info?.confident ?? true);
      }
    }

    return 'none';
  };

  // Punctuation helpers
  const getSrcPunctAfter = (idx: number) =>
    srcPunctuation.afterTokens.find(p => p.afterTokenIndex === idx)?.punct || '';
  const getSrcPunctBefore = (idx: number) =>
    srcPunctuation.beforeTokens.find(p => p.beforeTokenIndex === idx)?.punct || '';
  const getTgtPunctAfter = (idx: number) =>
    tgtPunctuation.afterTokens.find(p => p.afterTokenIndex === idx)?.punct || '';
  const getTgtPunctBefore = (idx: number) =>
    tgtPunctuation.beforeTokens.find(p => p.beforeTokenIndex === idx)?.punct || '';

  // Measure which source words are on which visual line
  const measure = useCallback(() => {
    const el = measureRef.current;
    if (!el) return;

    const wordEls = el.querySelectorAll<HTMLElement>('[data-src-idx]');
    if (wordEls.length === 0) {
      setSourceLineGroups([]);
      return;
    }

    const lines: number[][] = [];
    let currentLine: number[] = [];
    let lastTop = -Infinity;

    wordEls.forEach((wordEl) => {
      const idx = parseInt(wordEl.getAttribute('data-src-idx')!);
      const top = wordEl.offsetTop;

      if (currentLine.length === 0 || Math.abs(top - lastTop) < 3) {
        currentLine.push(idx);
        if (currentLine.length === 1) lastTop = top;
      } else {
        lines.push(currentLine);
        currentLine = [idx];
        lastTop = top;
      }
    });
    if (currentLine.length > 0) lines.push(currentLine);

    setSourceLineGroups(lines);
  }, []);

  // Initial measurement (before paint)
  useLayoutEffect(() => {
    measure(); // eslint-disable-line react-hooks/set-state-in-effect -- useLayoutEffect measurement must set state synchronously before paint
  }, [measure, srcTokens]);

  // Re-measure on container resize
  useEffect(() => {
    const el = measureRef.current;
    if (!el) return;

    const observer = new ResizeObserver(() => measure());
    observer.observe(el);
    return () => observer.disconnect();
  }, [measure]);

  // Distribute T4T tokens across source lines using alignment data
  const tgtLineGroups = useMemo(() => {
    if (!sourceLineGroups || sourceLineGroups.length === 0) return [];

    const totalSrc = srcTokens.length;
    const totalTgt = t4tTokens.length;
    if (totalTgt === 0) return sourceLineGroups.map(() => []);

    // Single line — all T4T tokens on that line
    if (sourceLineGroups.length === 1) {
      return [Array.from({ length: totalTgt }, (_, i) => i)];
    }

    // Compute effective source position for each T4T token
    const effectiveSrcPos = computeEffectiveSrcPositions(totalTgt, t4tAlignments, totalSrc);

    // If no alignment data at all, fall back to proportional
    if (!effectiveSrcPos) {
      return proportionalDistribute(sourceLineGroups, totalSrc, totalTgt);
    }

    // Compute boundary midpoints between adjacent source lines
    const boundaries: number[] = [];
    for (let i = 0; i < sourceLineGroups.length - 1; i++) {
      const lastOnLine = sourceLineGroups[i][sourceLineGroups[i].length - 1];
      const firstOnNext = sourceLineGroups[i + 1][0];
      boundaries.push((lastOnLine + firstOnNext) / 2);
    }

    // Find optimal T4T split point for each boundary
    // Greedy left-to-right: for each boundary, find the split that maximizes
    // (tokens before split aligned left of boundary) + (tokens after split aligned right)
    const splits = [0];
    for (const boundary of boundaries) {
      const searchStart = splits[splits.length - 1];

      // Count tokens from searchStart..end that are "right" of boundary
      let rightCount = 0;
      for (let j = searchStart; j < totalTgt; j++) {
        if (effectiveSrcPos[j] > boundary) rightCount++;
      }

      let leftCount = 0;
      let bestSplit = searchStart;
      let bestScore = rightCount; // score when all tokens go right

      for (let t = searchStart; t < totalTgt; t++) {
        if (effectiveSrcPos[t] <= boundary) leftCount++;
        else rightCount--;

        const score = leftCount + rightCount;
        if (score > bestScore) {
          bestScore = score;
          bestSplit = t + 1;
        }
      }

      splits.push(bestSplit);
    }
    splits.push(totalTgt);

    // Build groups from split points
    return splits.slice(0, -1).map((start, i) => {
      const end = splits[i + 1];
      return Array.from({ length: end - start }, (_, j) => start + j);
    });
  }, [sourceLineGroups, srcTokens.length, t4tTokens.length, t4tAlignments]);

  const hasLines = sourceLineGroups && sourceLineGroups.length > 0;

  return (
    <div className="relative">
      {/* Hidden measurement div — always present, same width as container */}
      <div
        ref={measureRef}
        className={hasLines ? 'absolute top-0 left-0 right-0 invisible pointer-events-none' : undefined}
        aria-hidden={hasLines || undefined}
      >
        {srcPunctuation.beforeFirst && <span>{srcPunctuation.beforeFirst}</span>}
        {srcTokens.map((token, idx) => {
          const punctBefore = getSrcPunctBefore(idx);
          const punctAfter = getSrcPunctAfter(idx);
          const isLast = idx === srcTokens.length - 1;
          return (
            <span key={idx} data-src-idx={idx}>
              {punctBefore}{token}{punctAfter}{!isLast && ' '}
            </span>
          );
        })}
      </div>

      {/* Interleaved source + T4T lines */}
      {hasLines && sourceLineGroups.map((srcIndices, lineIdx) => (
        <React.Fragment key={lineIdx}>
          {/* Source line */}
          <div>
            {lineIdx === 0 && srcPunctuation.beforeFirst && <span>{srcPunctuation.beforeFirst}</span>}
            {srcIndices.map((srcIdx, i) => {
              const punctBefore = getSrcPunctBefore(srcIdx);
              const punctAfter = getSrcPunctAfter(srcIdx);
              const isLastOnLine = i === srcIndices.length - 1;
              const intensity = getSourceHighlightIntensity(srcIdx);
              const highlightClass = getHighlightClass(intensity);
              const hasAlignment = alignmentBySourceIdx.has(srcIdx);
              const hoverClass = hasAlignment ? 'hover:bg-base-300/30' : 'hover:bg-base-content/10 rounded-sm';
              const isLookedUp = lookedUpWords.some(
                l => l.paragraphIdx === paragraphIdx && l.sentenceIdx === sentenceIdx && l.tokenIndices.includes(srcIdx)
              );
              const lookedUpClass = isLookedUp ? 'underline decoration-dotted decoration-2 decoration-primary underline-offset-4' : '';
              return (
                <span key={srcIdx}>
                  {punctBefore}
                  <span
                    className={`cursor-pointer ${lookedUpClass} ${highlightClass || hoverClass}`}
                    onMouseEnter={() => setSourceHover(paragraphIdx, sentenceIdx, srcIdx)}
                    onMouseLeave={() => setSourceHover(paragraphIdx, sentenceIdx, null)}
                    onClick={() => {
                      if (!sourceLang) return;
                      const group = alignmentBySourceIdx.get(srcIdx);

                      const sourceText = group?.isIdiom
                        ? group.sourceWords.map(i => srcTokens[i]).join(' ')
                        : srcTokens[srcIdx];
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
                        tokenIndices: group?.isIdiom ? group.sourceWords : [srcIdx],
                      });
                    }}
                  >
                    {srcTokens[srcIdx]}
                  </span>
                  {punctAfter}{!isLastOnLine && ' '}
                </span>
              );
            })}
          </div>

          {/* T4T line */}
          {tgtLineGroups[lineIdx] && tgtLineGroups[lineIdx].length > 0 && (
            <div
              className={`text-base-content/50${blurred ? ' select-none' : ''}`}
              style={{ fontSize: '0.7em' }}
            >
              {lineIdx === 0 && tgtPunctuation.beforeFirst && <span className={blurred ? 'blur-[4px]' : ''}>{tgtPunctuation.beforeFirst}</span>}
              {tgtLineGroups[lineIdx].map((tgtIdx, i) => {
                const punctBefore = getTgtPunctBefore(tgtIdx);
                const punctAfter = getTgtPunctAfter(tgtIdx);
                const isLastOnLine = i === tgtLineGroups[lineIdx].length - 1;

                if (blurred) {
                  // When blurred: per-word blur, unblur only aligned words on source hover
                  const isRevealed = hoveredSource?.key === key &&
                    alignmentBySourceIdx.get(hoveredSource.wordIdx)?.targetWords.includes(tgtIdx);
                  const revealHighlight = isRevealed ? getHighlightClass(getTargetHighlightIntensity(tgtIdx)) : '';
                  return (
                    <span key={tgtIdx}>
                      <span className={`transition-[filter] duration-200 ${isRevealed ? revealHighlight : 'blur-[4px]'}`}>
                        {punctBefore}{t4tTokens[tgtIdx]}{punctAfter}
                      </span>
                      {!isLastOnLine && ' '}
                    </span>
                  );
                }

                const intensity = getTargetHighlightIntensity(tgtIdx);
                const highlightClass = getHighlightClass(intensity);
                const hasAlignment = alignmentByTargetIdx.has(tgtIdx);
                const hoverClass = hasAlignment ? 'hover:bg-base-300/30' : 'hover:bg-base-content/10 rounded-sm';
                return (
                  <span key={tgtIdx}>
                    {punctBefore}
                    <span
                      className={`cursor-pointer ${highlightClass || hoverClass}`}
                      onMouseEnter={() => setTargetHover(paragraphIdx, sentenceIdx, tgtIdx)}
                      onMouseLeave={() => setTargetHover(paragraphIdx, sentenceIdx, null)}
                    >
                      {t4tTokens[tgtIdx]}
                    </span>
                    {punctAfter}{!isLastOnLine && ' '}
                  </span>
                );
              })}
            </div>
          )}
        </React.Fragment>
      ))}
    </div>
  );
}

/**
 * For each T4T token, compute an effective source position based on alignments.
 * Unaligned tokens are interpolated from their nearest aligned neighbors.
 * Returns null if no alignment data exists.
 */
function computeEffectiveSrcPositions(
  totalTgt: number,
  t4tAlignments: AlignmentGroup[] | null,
  totalSrc: number,
): number[] | null {
  // Handle null alignments
  if (!t4tAlignments) return null;

  const positions: (number | null)[] = new Array(totalTgt).fill(null);

  const seenGroupIds = new Set<number>();
  for (const group of t4tAlignments) {
    if (group && !seenGroupIds.has(group.groupId)) {
      seenGroupIds.add(group.groupId);
      // Use median source position for this alignment group
      const sorted = [...group.sourceWords].sort((a, b) => a - b);
      const median = sorted[Math.floor(sorted.length / 2)];
      for (const tgtIdx of group.targetWords) {
        if (tgtIdx < totalTgt) {
          positions[tgtIdx] = median;
        }
      }
    }
  }

  // Find first and last aligned token
  let firstAligned = -1;
  let lastAligned = -1;
  for (let i = 0; i < totalTgt; i++) {
    if (positions[i] !== null) {
      if (firstAligned === -1) firstAligned = i;
      lastAligned = i;
    }
  }

  if (firstAligned === -1) return null;

  // Extrapolate edges
  for (let i = 0; i < firstAligned; i++) {
    positions[i] = positions[firstAligned]!;
  }
  for (let i = lastAligned + 1; i < totalTgt; i++) {
    positions[i] = positions[lastAligned]!;
  }

  // Linearly interpolate gaps between aligned tokens
  let prev = firstAligned;
  for (let i = firstAligned + 1; i <= lastAligned; i++) {
    if (positions[i] !== null) {
      if (i - prev > 1) {
        const startVal = positions[prev]!;
        const endVal = positions[i]!;
        for (let j = prev + 1; j < i; j++) {
          positions[j] = startVal + ((j - prev) / (i - prev)) * (endVal - startVal);
        }
      }
      prev = i;
    }
  }

  return positions as number[];
}

/** Fallback: distribute T4T tokens proportionally by source line size. */
function proportionalDistribute(
  sourceLineGroups: number[][],
  totalSrc: number,
  totalTgt: number,
): number[][] {
  let tgtIdx = 0;
  return sourceLineGroups.map((srcIndices, lineIdx) => {
    let count: number;
    if (lineIdx === sourceLineGroups.length - 1) {
      count = totalTgt - tgtIdx;
    } else {
      count = Math.round((srcIndices.length / totalSrc) * totalTgt);
      count = Math.max(0, Math.min(count, totalTgt - tgtIdx));
    }
    const indices = Array.from({ length: count }, (_, i) => tgtIdx + i);
    tgtIdx += count;
    return indices;
  });
}

export default React.memo(InterlinearSentence);
