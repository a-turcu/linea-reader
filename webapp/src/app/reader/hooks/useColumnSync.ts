import { useLayoutEffect, useState, useRef, useEffect, RefObject } from 'react';
import { columnSyncConfig } from '@/config/columnSync';

// Debounce delay for sync detection - prevents excessive recalculation
const SYNC_DEBOUNCE_MS = 300;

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
 * Includes debouncing to prevent excessive recalculation during rapid updates.
 */
export function useColumnSync({
  gridRef,
  sentenceCount,
}: UseColumnSyncOptions): ColumnSyncResult {
  const [syncPoints, setSyncPoints] = useState<Set<number>>(new Set());
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Cleanup timer on unmount
  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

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

    // Clear any pending debounced calculation
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    // Debounce sync point detection to avoid excessive DOM queries
    debounceTimerRef.current = setTimeout(() => {
      const points = detectSyncPoints(grid, sentenceCount);
      setSyncPoints(points);
      debounceTimerRef.current = null;
    }, SYNC_DEBOUNCE_MS);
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
