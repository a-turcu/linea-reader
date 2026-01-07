'use client';

import { useRef, useCallback, useEffect, useState } from 'react';

interface SyncedScrollContainerProps {
  leftContent: React.ReactNode;
  rightContent: React.ReactNode;
  showRight: boolean;
}

export default function SyncedScrollContainer({
  leftContent,
  rightContent,
  showRight
}: SyncedScrollContainerProps) {
  const leftRef = useRef<HTMLDivElement>(null);
  const rightRef = useRef<HTMLDivElement>(null);
  const isScrolling = useRef<'left' | 'right' | null>(null);
  const [leftPositions, setLeftPositions] = useState<Map<number, number>>(new Map());
  const [rightPositions, setRightPositions] = useState<Map<number, number>>(new Map());

  // Build position maps when content changes
  const updatePositionMaps = useCallback(() => {
    const leftMap = new Map<number, number>();
    const rightMap = new Map<number, number>();

    if (leftRef.current) {
      leftRef.current.querySelectorAll('[data-paragraph-index]').forEach(el => {
        const idx = parseInt(el.getAttribute('data-paragraph-index')!);
        leftMap.set(idx, (el as HTMLElement).offsetTop);
      });
    }

    if (rightRef.current) {
      rightRef.current.querySelectorAll('[data-paragraph-index]').forEach(el => {
        const idx = parseInt(el.getAttribute('data-paragraph-index')!);
        rightMap.set(idx, (el as HTMLElement).offsetTop);
      });
    }

    setLeftPositions(leftMap);
    setRightPositions(rightMap);
  }, []);

  // Update position maps on mount and when content changes
  useEffect(() => {
    // Delay to ensure DOM is rendered
    const timer = setTimeout(updatePositionMaps, 100);
    return () => clearTimeout(timer);
  }, [leftContent, rightContent, updatePositionMaps]);

  // Handle resize
  useEffect(() => {
    const handleResize = () => updatePositionMaps();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [updatePositionMaps]);

  // Find paragraph at scroll position
  const findParagraphAtPosition = useCallback((scrollTop: number, positions: Map<number, number>) => {
    let currentParagraph = 0;
    const sorted = Array.from(positions.entries()).sort((a, b) => a[0] - b[0]);

    for (const [idx, top] of sorted) {
      if (top <= scrollTop + 50) { // 50px threshold for better UX
        currentParagraph = idx;
      } else {
        break;
      }
    }

    return currentParagraph;
  }, []);

  // Sync scroll position
  const syncScroll = useCallback((
    sourceScrollTop: number,
    sourcePositions: Map<number, number>,
    targetPositions: Map<number, number>,
    targetRef: React.RefObject<HTMLDivElement | null>
  ) => {
    if (!targetRef.current || sourcePositions.size === 0 || targetPositions.size === 0) return;

    const paragraphIdx = findParagraphAtPosition(sourceScrollTop, sourcePositions);
    const sourceTop = sourcePositions.get(paragraphIdx) ?? 0;
    const targetTop = targetPositions.get(paragraphIdx) ?? 0;

    // Calculate relative position within paragraph
    const nextSourceTop = sourcePositions.get(paragraphIdx + 1);
    const nextTargetTop = targetPositions.get(paragraphIdx + 1);

    if (nextSourceTop !== undefined && nextTargetTop !== undefined) {
      const sourceParagraphHeight = nextSourceTop - sourceTop;
      const targetParagraphHeight = nextTargetTop - targetTop;

      if (sourceParagraphHeight > 0) {
        const relativePos = (sourceScrollTop - sourceTop) / sourceParagraphHeight;
        const targetScrollTop = targetTop + relativePos * targetParagraphHeight;
        targetRef.current.scrollTop = targetScrollTop;
        return;
      }
    }

    // Fallback: just scroll to paragraph top
    targetRef.current.scrollTop = targetTop;
  }, [findParagraphAtPosition]);

  const handleLeftScroll = useCallback(() => {
    if (isScrolling.current === 'right' || !showRight) return;
    isScrolling.current = 'left';

    const scrollTop = leftRef.current?.scrollTop ?? 0;
    syncScroll(scrollTop, leftPositions, rightPositions, rightRef);

    requestAnimationFrame(() => {
      isScrolling.current = null;
    });
  }, [leftPositions, rightPositions, syncScroll, showRight]);

  const handleRightScroll = useCallback(() => {
    if (isScrolling.current === 'left') return;
    isScrolling.current = 'right';

    const scrollTop = rightRef.current?.scrollTop ?? 0;
    syncScroll(scrollTop, rightPositions, leftPositions, leftRef);

    requestAnimationFrame(() => {
      isScrolling.current = null;
    });
  }, [leftPositions, rightPositions, syncScroll]);

  return (
    <div className={`flex flex-1 gap-4 p-4 overflow-hidden ${showRight ? '' : ''}`}>
      {/* Left column - Original */}
      <div
        ref={leftRef}
        className={`overflow-y-auto ${showRight ? 'flex-1' : 'w-full max-w-3xl mx-auto'}`}
        onScroll={handleLeftScroll}
      >
        {leftContent}
      </div>

      {/* Right column - Translation */}
      {showRight && (
        <div
          ref={rightRef}
          className="flex-1 overflow-y-auto border-l border-base-300 pl-4"
          onScroll={handleRightScroll}
        >
          {rightContent}
        </div>
      )}
    </div>
  );
}
