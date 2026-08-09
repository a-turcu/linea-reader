'use client';

import { useCallback, useState } from 'react';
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

  if (pageCount === 0) return null;

  const progressPercent = ((currentPage + 1) / pageCount) * 100;

  return (
    <nav
      {...barProps}
      data-tutorial="page-navigation"
      className={`fixed bottom-0 left-0 right-0 z-40 h-11 flex items-center justify-center px-4
        bg-base-200/95 backdrop-blur-sm shadow-[0_-1px_3px_rgba(0,0,0,0.1)]
        transition-all duration-300 ease-in-out
        ${visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-full pointer-events-none'}`}
    >
      {/* Progress strip along top edge */}
      <div className="absolute top-0 left-0 right-0 h-0.5 bg-base-content/10">
        <div
          className="h-full bg-primary transition-[width] duration-300"
          style={{ width: `${progressPercent}%` }}
        />
      </div>

      {/* Coverage indicator (left) */}
      <span
        className="absolute left-4 text-xs text-base-content/60 tabular-nums whitespace-nowrap"
        title="Approximate vocabulary coverage on this page"
      >
        {coverage != null && coverage > 0 ? `~${Math.round(coverage * 100)}% known` : ''}
      </span>

      {/* Centered navigation controls */}
      <div className="flex items-center gap-1">
        {/* Previous */}
        <button
          onClick={handlePrev}
          disabled={disabled || currentPage === 0}
          className="btn btn-ghost btn-sm btn-square"
          title="Previous page (←)"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>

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
            className="text-xs text-base-content/60 hover:text-base-content tabular-nums whitespace-nowrap min-w-[4rem] text-center"
            disabled={disabled}
            title="Click to jump to page"
          >
            {currentPage + 1} / {pageCount}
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
      </div>

      {/* New words badge (right) */}
      {newWordsCount > 0 && (
        <button
          onClick={onNewWordsClick}
          className="absolute right-4 badge badge-primary badge-sm gap-1 cursor-pointer hover:badge-secondary transition-colors"
          title={`${newWordsCount} new word${newWordsCount === 1 ? '' : 's'} this session`}
        >
          <BookOpen className="w-3 h-3" />
          {newWordsCount}
        </button>
      )}
    </nav>
  );
}
