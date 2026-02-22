'use client';

import { useEffect, useState, useRef } from 'react';

interface TranslationCoverProps {
  isVisible: boolean;
  onReveal: () => void;
  columnRef?: React.RefObject<HTMLDivElement | null>;
}

// Minimum top position to avoid covering header buttons
const HEADER_HEIGHT = 72;

/**
 * A cover that hides the translation column for self-testing.
 * Designed for quick toggling - snappy animation, minimal distraction.
 * Semi-transparent to show text scrolling underneath.
 * Uses fixed positioning to avoid affecting scroll dimensions.
 */
export default function TranslationCover({ isVisible, onReveal, columnRef }: TranslationCoverProps) {
  // Start with shouldRender and isAnimating matching isVisible to prevent flash on page changes
  const [shouldRender, setShouldRender] = useState(isVisible);
  const [isAnimating, setIsAnimating] = useState(isVisible);
  const [columnRect, setColumnRect] = useState<DOMRect | null>(null);
  const anchorRef = useRef<HTMLDivElement>(null);
  const isInitialMount = useRef(true);

  useEffect(() => {
    if (isVisible) {
      setShouldRender(true); // eslint-disable-line react-hooks/set-state-in-effect -- animation state machine requires synchronous setState
      // Skip animation delay on initial mount to prevent flash
      if (isInitialMount.current) {
        setIsAnimating(true);
        isInitialMount.current = false;
      } else {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => setIsAnimating(true));
        });
      }
    } else {
      isInitialMount.current = false;
      setIsAnimating(false);
      const timer = setTimeout(() => setShouldRender(false), 100);
      return () => clearTimeout(timer);
    }
  }, [isVisible]);

  // Track the column position for fixed elements
  useEffect(() => {
    if (!isVisible) return;

    const updatePosition = () => {
      const el = columnRef?.current ?? anchorRef.current?.parentElement;
      if (el) {
        setColumnRect(el.getBoundingClientRect());
      }
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);

    // Use an interval to track scroll position changes smoothly
    const interval = setInterval(updatePosition, 16);

    return () => {
      window.removeEventListener('resize', updatePosition);
      clearInterval(interval);
    };
  }, [isVisible, columnRef]);

  if (!shouldRender) return null;

  return (
    <>
      {/* Invisible anchor to track column position */}
      <div ref={anchorRef} className="absolute top-0 left-0 w-0 h-0" />

      {/* Backdrop - fixed position, semi-transparent, covers only the text area */}
      {/* pointer-events: none allows scrolling through the cover */}
      <div
        className={`fixed z-[100] select-none bg-base-100/90 backdrop-blur-[6px] transition-opacity duration-100 pointer-events-none ${
          isAnimating ? 'opacity-100' : 'opacity-0'
        }`}
        style={{
          top: columnRect ? Math.max(columnRect.top, HEADER_HEIGHT) : HEADER_HEIGHT,
          bottom: 60, // Fixed distance from bottom for navigation
          left: columnRect ? columnRect.left - 16 : '50%',
          width: columnRect ? columnRect.width + 16 : '50%', // +16 to compensate for left offset, stops at column edge
        }}
        aria-hidden="true"
      />

      {/* Label - centered over the right column, pointer-events-auto to capture clicks */}
      <div
        className={`fixed top-1/2 -translate-y-1/2 z-[101] flex flex-col items-center gap-2 cursor-pointer pointer-events-auto transition-opacity duration-100 ${
          isAnimating ? 'opacity-100' : 'opacity-0'
        }`}
        style={{
          left: columnRect ? columnRect.left + columnRect.width / 2 : '75%',
          transform: 'translate(-50%, -50%)',
        }}
        onClick={onReveal}
      >
        <span className="text-sm font-medium text-base-content/50 tracking-wide">
          Translation hidden
        </span>
        <kbd className="kbd kbd-sm bg-base-200/80 text-base-content/40 border-base-300/50">
          T
        </kbd>
      </div>
    </>
  );
}
