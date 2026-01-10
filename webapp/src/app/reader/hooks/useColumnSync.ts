import { useLayoutEffect, useState, RefObject } from 'react';
import { columnSyncConfig } from '@/config/columnSync';

interface UseColumnSyncOptions {
  leftColumnRef: RefObject<HTMLDivElement | null>;
  rightColumnRef: RefObject<HTMLDivElement | null>;
  sentenceCount: number;
  paragraphStartIndices: Set<number>;
}

interface ColumnSyncResult {
  syncIndices: Set<number>;
  // Spacing (in pixels) to add after each paragraph in left column
  leftParagraphSpacing: Map<number, number>;
  // Spacing (in pixels) to add after each paragraph in right column
  rightParagraphSpacing: Map<number, number>;
}

/**
 * Hook to align paragraphs between original and translation columns.
 * Measures paragraph end positions and adds spacing to the shorter column
 * so that the next paragraph starts at the same vertical position.
 */
export function useColumnSync({
  leftColumnRef,
  rightColumnRef,
  sentenceCount,
  paragraphStartIndices,
}: UseColumnSyncOptions): ColumnSyncResult {
  const [result, setResult] = useState<ColumnSyncResult>({
    syncIndices: new Set(),
    leftParagraphSpacing: new Map(),
    rightParagraphSpacing: new Map(),
  });

  useLayoutEffect(() => {
    if (!columnSyncConfig.enabled || sentenceCount === 0) {
      setResult({
        syncIndices: new Set(),
        leftParagraphSpacing: new Map(),
        rightParagraphSpacing: new Map(),
      });
      return;
    }

    const leftColumn = leftColumnRef.current;
    const rightColumn = rightColumnRef.current;

    if (!leftColumn || !rightColumn) {
      setResult({
        syncIndices: new Set(),
        leftParagraphSpacing: new Map(),
        rightParagraphSpacing: new Map(),
      });
      return;
    }

    const newResult = calculateParagraphSpacing(leftColumn, rightColumn, paragraphStartIndices);
    setResult(newResult);
  }, [leftColumnRef, rightColumnRef, sentenceCount, paragraphStartIndices]);

  return result;
}

function calculateParagraphSpacing(
  leftColumn: HTMLDivElement,
  rightColumn: HTMLDivElement,
  paragraphStartIndices: Set<number>
): ColumnSyncResult {
  const syncIndices = new Set<number>();
  const leftParagraphSpacing = new Map<number, number>();
  const rightParagraphSpacing = new Map<number, number>();

  const paragraphStartArray = Array.from(paragraphStartIndices).sort((a, b) => a - b);

  // Track cumulative spacing added to each column
  let cumulativeLeftSpacing = 0;
  let cumulativeRightSpacing = 0;

  // For each paragraph (starting from the second), measure where it starts
  // and add spacing BEFORE the paragraph that starts earlier
  for (let pIdx = 1; pIdx < paragraphStartArray.length; pIdx++) {
    const sentenceIdx = paragraphStartArray[pIdx];

    const leftEl = leftColumn.querySelector(`[data-sentence-idx="${sentenceIdx}"]`);
    const rightEl = rightColumn.querySelector(`[data-sentence-idx="${sentenceIdx}"]`);

    if (!leftEl || !rightEl) continue;

    // Get the TOP position of the first sentence of this paragraph
    const leftTop = leftEl.getBoundingClientRect().top;
    const rightTop = rightEl.getBoundingClientRect().top;

    // Adjust for cumulative spacing already planned
    const adjustedLeftTop = leftTop + cumulativeLeftSpacing;
    const adjustedRightTop = rightTop + cumulativeRightSpacing;

    // Calculate the difference
    const diff = adjustedLeftTop - adjustedRightTop;

    if (Math.abs(diff) > 5) { // Only add spacing if difference is noticeable
      if (diff > 0) {
        // Left paragraph starts lower - add spacing before right paragraph to push it down
        rightParagraphSpacing.set(pIdx, diff);
        cumulativeRightSpacing += diff;
      } else {
        // Right paragraph starts lower - add spacing before left paragraph to push it down
        leftParagraphSpacing.set(pIdx, -diff);
        cumulativeLeftSpacing += -diff;
      }
    }
  }

  // Per-sentence drift checking is commented out for now
  /*
  const { driftThreshold, checkInterval } = columnSyncConfig;
  const leftContainerTop = leftColumn.getBoundingClientRect().top;
  const rightContainerTop = rightColumn.getBoundingClientRect().top;

  for (let idx = checkInterval - 1; idx < sentenceCount; idx += checkInterval) {
    const leftEl = leftColumn.querySelector(`[data-sentence-idx="${idx}"]`);
    const rightEl = rightColumn.querySelector(`[data-sentence-idx="${idx}"]`);

    if (!leftEl || !rightEl) continue;

    const leftTop = leftEl.getBoundingClientRect().top - leftContainerTop;
    const rightTop = rightEl.getBoundingClientRect().top - rightContainerTop;

    const drift = Math.abs(leftTop - rightTop);

    if (drift > driftThreshold) {
      syncIndices.add(idx);
    }
  }
  */

  return { syncIndices, leftParagraphSpacing, rightParagraphSpacing };
}
