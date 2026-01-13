'use client';

import { useCallback, useState } from 'react';

interface PageNavigationProps {
  currentPage: number;
  pageCount: number;
  onPageChange: (page: number) => void;
  disabled?: boolean;
}

export default function PageNavigation({
  currentPage,
  pageCount,
  onPageChange,
  disabled = false,
}: PageNavigationProps) {
  const [jumpInput, setJumpInput] = useState('');
  const [showJumpInput, setShowJumpInput] = useState(false);

  const handlePrev = useCallback(() => {
    if (currentPage > 0) {
      onPageChange(currentPage - 1);
    }
  }, [currentPage, onPageChange]);

  const handleNext = useCallback(() => {
    if (currentPage < pageCount - 1) {
      onPageChange(currentPage + 1);
    }
  }, [currentPage, pageCount, onPageChange]);

  const handleJump = useCallback(() => {
    const pageNum = parseInt(jumpInput, 10);
    if (!isNaN(pageNum) && pageNum >= 1 && pageNum <= pageCount) {
      onPageChange(pageNum - 1); // Convert to 0-indexed
      setShowJumpInput(false);
      setJumpInput('');
    }
  }, [jumpInput, pageCount, onPageChange]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      handleJump();
    } else if (e.key === 'Escape') {
      setShowJumpInput(false);
      setJumpInput('');
    }
  }, [handleJump]);

  if (pageCount === 0) {
    return null;
  }

  return (
    <div className="flex items-center justify-center gap-4 py-3 border-t border-base-300 bg-base-100">
      {/* Previous button */}
      <button
        onClick={handlePrev}
        disabled={disabled || currentPage === 0}
        className="btn btn-sm btn-ghost"
        aria-label="Previous page"
      >
        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
          <path fillRule="evenodd" d="M12.707 5.293a1 1 0 010 1.414L9.414 10l3.293 3.293a1 1 0 01-1.414 1.414l-4-4a1 1 0 010-1.414l4-4a1 1 0 011.414 0z" clipRule="evenodd" />
        </svg>
        Prev
      </button>

      {/* Page indicator / Jump input */}
      {showJumpInput ? (
        <div className="flex items-center gap-2">
          <input
            type="number"
            min={1}
            max={pageCount}
            value={jumpInput}
            onChange={(e) => setJumpInput(e.target.value)}
            onKeyDown={handleKeyDown}
            onBlur={() => {
              if (!jumpInput) setShowJumpInput(false);
            }}
            className="input input-sm input-bordered w-16 text-center"
            autoFocus
            placeholder={String(currentPage + 1)}
          />
          <span className="text-base-content/60">of {pageCount}</span>
          <button
            onClick={handleJump}
            className="btn btn-sm btn-primary"
            disabled={!jumpInput}
          >
            Go
          </button>
        </div>
      ) : (
        <button
          onClick={() => setShowJumpInput(true)}
          className="btn btn-sm btn-ghost font-normal"
          disabled={disabled}
        >
          Page {currentPage + 1} of {pageCount}
        </button>
      )}

      {/* Next button */}
      <button
        onClick={handleNext}
        disabled={disabled || currentPage >= pageCount - 1}
        className="btn btn-sm btn-ghost"
        aria-label="Next page"
      >
        Next
        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
          <path fillRule="evenodd" d="M7.293 14.707a1 1 0 010-1.414L10.586 10 7.293 6.707a1 1 0 011.414-1.414l4 4a1 1 0 010 1.414l-4 4a1 1 0 01-1.414 0z" clipRule="evenodd" />
        </svg>
      </button>
    </div>
  );
}
