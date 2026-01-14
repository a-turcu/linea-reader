'use client';

import { useEffect, useState, useRef } from 'react';

interface TranslationCoverProps {
  isVisible: boolean;
  onReveal: () => void;
}

/**
 * A cover that hides the translation column for self-testing.
 * Designed for quick toggling - snappy animation, minimal distraction.
 * Semi-transparent to show text scrolling underneath.
 * Uses fixed positioning to avoid affecting scroll dimensions.
 */
export default function TranslationCover({ isVisible, onReveal }: TranslationCoverProps) {
  const [shouldRender, setShouldRender] = useState(false);
  const [isAnimating, setIsAnimating] = useState(false);
  const [columnRect, setColumnRect] = useState<DOMRect | null>(null);
  const anchorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isVisible) {
      setShouldRender(true);
      requestAnimationFrame(() => {
        requestAnimationFrame(() => setIsAnimating(true));
      });
    } else {
      setIsAnimating(false);
      const timer = setTimeout(() => setShouldRender(false), 100);
      return () => clearTimeout(timer);
    }
  }, [isVisible]);

  // Track the column position for fixed elements
  useEffect(() => {
    if (!isVisible || !anchorRef.current) return;

    const updatePosition = () => {
      const parent = anchorRef.current?.parentElement;
      if (parent) {
        setColumnRect(parent.getBoundingClientRect());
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
  }, [isVisible]);

  if (!shouldRender) return null;

  return (
    <>
      {/* Invisible anchor to track column position */}
      <div ref={anchorRef} className="absolute top-0 left-0 w-0 h-0" />

      {/* Backdrop - fixed position, semi-transparent, covers only the text area */}
      <div
        className={`fixed z-[100] cursor-pointer select-none bg-base-100/80 backdrop-blur-[2px] transition-opacity duration-100 ${
          isAnimating ? 'opacity-100' : 'opacity-0'
        }`}
        style={{
          top: columnRect ? columnRect.top : 0,
          bottom: 60, // Fixed distance from bottom for navigation
          left: columnRect ? columnRect.left - 16 : '50%',
          width: columnRect ? columnRect.width + 32 : '50%',
        }}
        onClick={onReveal}
        role="button"
        aria-label="Click or press T to reveal translation"
      />

      {/* Label - centered over the right column */}
      <div
        className={`fixed top-1/2 -translate-y-1/2 z-[101] flex flex-col items-center gap-2 cursor-pointer transition-opacity duration-100 ${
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
