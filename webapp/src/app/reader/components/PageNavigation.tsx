'use client';

import { useCallback, useState, useRef } from 'react';
import { ChevronLeft, ChevronRight, BookOpen } from 'lucide-react';

interface PageNavigationProps {
  currentPage: number;
  pageCount: number;
  onPageChange: (page: number) => void;
  disabled?: boolean;
  visible: boolean;
  barProps: {
    onMouseEnter: () => void;
    onMouseLeave: () => void;
  };
  /** Vocabulary coverage 0-1, null if not yet calculated */
  coverage?: number | null;
  /** Count of new words encountered this session */
  newWordsCount?: number;
  /** Callback when word summary badge is clicked */
  onNewWordsClick?: () => void;
}

export default function PageNavigation({
  currentPage,
  pageCount,
  onPageChange,
  disabled = false,
  visible,
  barProps,
  coverage,
  newWordsCount = 0,
  onNewWordsClick,
}: PageNavigationProps) {
  const [jumpInput, setJumpInput] = useState('');
  const [showJumpInput, setShowJumpInput] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [dragPage, setDragPage] = useState(currentPage);
  const sliderRef = useRef<HTMLInputElement>(null);

  const handlePrev = useCallback(() => {
    if (currentPage > 0) onPageChange(currentPage - 1);
  }, [currentPage, onPageChange]);

  const handleNext = useCallback(() => {
    if (currentPage < pageCount - 1) onPageChange(currentPage + 1);
  }, [currentPage, pageCount, onPageChange]);

  const handleJump = useCallback(() => {
    const pageNum = parseInt(jumpInput, 10);
    if (!isNaN(pageNum) && pageNum >= 1 && pageNum <= pageCount) {
      onPageChange(pageNum - 1);
      setShowJumpInput(false);
      setJumpInput('');
    }
  }, [jumpInput, pageCount, onPageChange]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Enter') handleJump();
    else if (e.key === 'Escape') {
      setShowJumpInput(false);
      setJumpInput('');
    }
  }, [handleJump]);

  const handleSliderChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const value = parseInt(e.target.value, 10);
    setDragPage(value);
    if (!isDragging) {
      onPageChange(value);
    }
  }, [isDragging, onPageChange]);

  const handleSliderPointerDown = useCallback((e: React.PointerEvent<HTMLInputElement>) => {
    setIsDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  }, []);

  const handleSliderPointerUp = useCallback(() => {
    if (isDragging) {
      setIsDragging(false);
      onPageChange(dragPage);
    }
  }, [isDragging, dragPage, onPageChange]);

  if (pageCount === 0) return null;

  const displayPage = isDragging ? dragPage : currentPage;

  return (
    <nav
      {...barProps}
      data-tutorial="page-navigation"
      className={`fixed bottom-0 left-0 right-0 z-40 h-11 flex items-center px-4 gap-3
        bg-base-200/95 backdrop-blur-sm shadow-[0_-1px_3px_rgba(0,0,0,0.1)]
        transition-all duration-300 ease-in-out
        ${visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-full pointer-events-none'}`}
    >
      {/* Coverage indicator (left) */}
      <span
        className="text-xs text-base-content/60 tabular-nums whitespace-nowrap min-w-[3.5rem]"
        title="Approximate vocabulary coverage on this page"
      >
        {coverage != null && coverage > 0 ? `~${Math.round(coverage * 100)}%` : ''}
      </span>

      {/* Previous */}
      <button
        onClick={handlePrev}
        disabled={disabled || currentPage === 0}
        className="btn btn-ghost btn-sm btn-square"
        title="Previous page (←)"
      >
        <ChevronLeft className="w-5 h-5" />
      </button>

      {/* Progress slider */}
      <input
        ref={sliderRef}
        type="range"
        min={0}
        max={pageCount - 1}
        value={displayPage}
        onChange={handleSliderChange}
        onPointerDown={handleSliderPointerDown}
        onPointerUp={handleSliderPointerUp}
        className="range range-xs range-primary flex-1"
        disabled={disabled}
        title={`Page ${displayPage + 1} of ${pageCount}`}
      />

      {/* Page indicator / Jump input */}
      {showJumpInput ? (
        <div className="flex items-center gap-1.5">
          <input
            type="number"
            min={1}
            max={pageCount}
            value={jumpInput}
            onChange={(e) => setJumpInput(e.target.value)}
            onKeyDown={handleKeyDown}
            onBlur={() => { if (!jumpInput) setShowJumpInput(false); }}
            className="input input-xs input-bordered w-14 text-center"
            autoFocus
            placeholder={String(currentPage + 1)}
          />
          <span className="text-xs text-base-content/50">/ {pageCount}</span>
        </div>
      ) : (
        <button
          onClick={() => setShowJumpInput(true)}
          className="text-xs text-base-content/60 hover:text-base-content tabular-nums whitespace-nowrap min-w-[4rem] text-right"
          disabled={disabled}
          title="Click to jump to page"
        >
          {displayPage + 1} / {pageCount}
        </button>
      )}

      {/* Next */}
      <button
        onClick={handleNext}
        disabled={disabled || currentPage >= pageCount - 1}
        className="btn btn-ghost btn-sm btn-square"
        title="Next page (→)"
      >
        <ChevronRight className="w-5 h-5" />
      </button>

      {/* New words badge (right) */}
      {newWordsCount > 0 && (
        <button
          onClick={onNewWordsClick}
          className="badge badge-primary badge-sm gap-1 cursor-pointer hover:badge-secondary transition-colors"
          title={`${newWordsCount} new word${newWordsCount === 1 ? '' : 's'} this session`}
        >
          <BookOpen className="w-3 h-3" />
          {newWordsCount}
        </button>
      )}
    </nav>
  );
}
