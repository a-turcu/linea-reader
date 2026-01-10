import { useLayoutEffect, useState, RefObject } from 'react';
import { columnSyncConfig } from '@/config/columnSync';

interface UseColumnSyncOptions {
  leftColumnRef: RefObject<HTMLDivElement | null>;
  rightColumnRef: RefObject<HTMLDivElement | null>;
  sentenceCount: number;
}

/**
 * Hook to detect which sentences should start on a new line in both columns.
 * When drift between columns exceeds threshold, marks that sentence for a line break.
 */
export function useColumnSync({
  leftColumnRef,
  rightColumnRef,
  sentenceCount,
}: UseColumnSyncOptions): Set<number> {
  const [syncIndices, setSyncIndices] = useState<Set<number>>(new Set());

  useLayoutEffect(() => {
    if (!columnSyncConfig.enabled || sentenceCount === 0) {
      setSyncIndices(new Set());
      return;
    }

    const leftColumn = leftColumnRef.current;
    const rightColumn = rightColumnRef.current;

    if (!leftColumn || !rightColumn) {
      setSyncIndices(new Set());
      return;
    }

    const indices = calculateSyncIndices(leftColumn, rightColumn, sentenceCount);
    setSyncIndices(indices);
  }, [leftColumnRef, rightColumnRef, sentenceCount]);

  return syncIndices;
}

function calculateSyncIndices(
  leftColumn: HTMLDivElement,
  rightColumn: HTMLDivElement,
  sentenceCount: number
): Set<number> {
  const { driftThreshold, checkInterval } = columnSyncConfig;
  const syncIndices = new Set<number>();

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
      // Mark this sentence to start on a new line in both columns
      syncIndices.add(idx);
    }
  }

  return syncIndices;
}
