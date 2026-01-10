import { useEffect, useState, RefObject } from 'react';
import { columnSyncConfig } from '@/config/columnSync';

export interface SyncPoint {
  afterSentenceIdx: number;
  leftSpacerPx: number;
  rightSpacerPx: number;
}

interface UseColumnSyncOptions {
  leftColumnRef: RefObject<HTMLDivElement | null>;
  rightColumnRef: RefObject<HTMLDivElement | null>;
  sentenceCount: number;
}

/**
 * Hook to calculate sync points between two text columns.
 * Measures vertical positions of sentences and determines where to insert spacers
 * to keep the columns roughly aligned.
 */
export function useColumnSync({
  leftColumnRef,
  rightColumnRef,
  sentenceCount,
}: UseColumnSyncOptions): SyncPoint[] {
  const [syncPoints, setSyncPoints] = useState<SyncPoint[]>([]);

  useEffect(() => {
    if (!columnSyncConfig.enabled) {
      setSyncPoints([]);
      return;
    }

    const leftColumn = leftColumnRef.current;
    const rightColumn = rightColumnRef.current;

    if (!leftColumn || !rightColumn || sentenceCount === 0) {
      setSyncPoints([]);
      return;
    }

    // Use requestAnimationFrame to ensure layout is complete
    const rafId = requestAnimationFrame(() => {
      const points = calculateSyncPoints(leftColumn, rightColumn, sentenceCount);
      setSyncPoints(points);
    });

    return () => cancelAnimationFrame(rafId);
  }, [leftColumnRef, rightColumnRef, sentenceCount]);

  return syncPoints;
}

function calculateSyncPoints(
  leftColumn: HTMLDivElement,
  rightColumn: HTMLDivElement,
  sentenceCount: number
): SyncPoint[] {
  const { driftThreshold, checkInterval } = columnSyncConfig;
  const syncPoints: SyncPoint[] = [];

  const leftContainerTop = leftColumn.getBoundingClientRect().top;
  const rightContainerTop = rightColumn.getBoundingClientRect().top;

  // Track cumulative spacer heights we've added
  let leftCumulativeSpacer = 0;
  let rightCumulativeSpacer = 0;

  for (let idx = checkInterval - 1; idx < sentenceCount; idx += checkInterval) {
    const leftEl = leftColumn.querySelector(`[data-sentence-idx="${idx}"]`);
    const rightEl = rightColumn.querySelector(`[data-sentence-idx="${idx}"]`);

    if (!leftEl || !rightEl) continue;

    // Get position relative to container top
    const leftTop = leftEl.getBoundingClientRect().top - leftContainerTop + leftCumulativeSpacer;
    const rightTop = rightEl.getBoundingClientRect().top - rightContainerTop + rightCumulativeSpacer;

    const drift = leftTop - rightTop;

    if (Math.abs(drift) > driftThreshold) {
      const point: SyncPoint = {
        afterSentenceIdx: idx - 1,
        leftSpacerPx: 0,
        rightSpacerPx: 0,
      };

      if (drift > 0) {
        // Left is lower (right is ahead), add spacer to right
        point.rightSpacerPx = drift;
        rightCumulativeSpacer += drift;
      } else {
        // Left is higher (left is ahead), add spacer to left
        point.leftSpacerPx = Math.abs(drift);
        leftCumulativeSpacer += Math.abs(drift);
      }

      syncPoints.push(point);
    }
  }

  return syncPoints;
}
