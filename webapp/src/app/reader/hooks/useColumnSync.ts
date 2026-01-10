import { useLayoutEffect, useState, RefObject } from 'react';
import { columnSyncConfig } from '@/config/columnSync';

interface UseColumnSyncOptions {
  gridRef: RefObject<HTMLDivElement | null>;
  sentenceCount: number;
}

interface ColumnSyncResult {
  // Set of sentence indices where a new grid row should start
  syncPoints: Set<number>;
}

/**
 * Hook to detect where drift exceeds threshold.
 * Returns sync points where paragraphs should be split into sub-rows.
 */
export function useColumnSync({
  gridRef,
  sentenceCount,
}: UseColumnSyncOptions): ColumnSyncResult {
  const [syncPoints, setSyncPoints] = useState<Set<number>>(new Set());

  useLayoutEffect(() => {
    if (!columnSyncConfig.enabled || sentenceCount === 0) {
      setSyncPoints(new Set());
      return;
    }

    const grid = gridRef.current;
    if (!grid) {
      setSyncPoints(new Set());
      return;
    }

    const points = detectSyncPoints(grid, sentenceCount);
    setSyncPoints(points);
  }, [gridRef, sentenceCount]);

  return { syncPoints };
}

function detectSyncPoints(grid: HTMLDivElement, sentenceCount: number): Set<number> {
  const syncPoints = new Set<number>();
  const { driftThreshold, minSentencesBetweenSync } = columnSyncConfig;

  let lastSyncIdx = -minSentencesBetweenSync; // Allow sync from the start

  for (let idx = 0; idx < sentenceCount; idx++) {
    // Skip if too close to last sync point
    if (idx - lastSyncIdx < minSentencesBetweenSync) continue;

    const elements = grid.querySelectorAll(`[data-sentence-idx="${idx}"]`);
    if (elements.length < 2) continue;

    const leftTop = elements[0].getBoundingClientRect().top;
    const rightTop = elements[1].getBoundingClientRect().top;
    const drift = Math.abs(leftTop - rightTop);

    if (drift > driftThreshold) {
      syncPoints.add(idx);
      lastSyncIdx = idx;
    }
  }

  return syncPoints;
}
