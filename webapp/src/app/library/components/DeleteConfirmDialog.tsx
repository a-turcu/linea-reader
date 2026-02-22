'use client';

import { useEffect, useState } from 'react';
import { FiBook, FiAlertCircle } from 'react-icons/fi';
import type { Book } from '@/types/book';

interface DeleteConfirmDialogProps {
  book: Book | null;
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (book: Book) => void;
}

export default function DeleteConfirmDialog({
  book,
  isOpen,
  onClose,
  onConfirm,
}: DeleteConfirmDialogProps) {
  const [isAnimating, setIsAnimating] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      // Trigger entrance animation
      requestAnimationFrame(() => setIsAnimating(true));
    } else {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- resetting animation state on close
      setIsAnimating(false);
      setIsDeleting(false);
    }
  }, [isOpen]);

  const handleConfirm = async () => {
    if (!book) return;
    setIsDeleting(true);
    // Small delay for visual feedback
    await new Promise(resolve => setTimeout(resolve, 150));
    onConfirm(book);
    onClose();
  };

  const handleClose = () => {
    if (isDeleting) return;
    setIsAnimating(false);
    setTimeout(onClose, 150);
  };

  if (!isOpen || !book) return null;

  return (
    <dialog className="modal modal-open">
      {/* Backdrop */}
      <div
        className={`fixed inset-0 bg-black/40 backdrop-blur-[2px] transition-opacity duration-200 ${
          isAnimating ? 'opacity-100' : 'opacity-0'
        }`}
        onClick={handleClose}
      />

      {/* Dialog */}
      <div
        className={`modal-box relative overflow-hidden bg-base-100 shadow-2xl border border-base-300/50 max-w-sm transform transition-all duration-200 ease-out ${
          isAnimating
            ? 'opacity-100 scale-100 translate-y-0'
            : 'opacity-0 scale-95 translate-y-4'
        }`}
      >
        {/* Subtle decorative gradient */}
        <div className="absolute inset-0 bg-gradient-to-b from-error/5 to-transparent pointer-events-none" />

        {/* Content */}
        <div className="relative">
          {/* Icon header */}
          <div className="flex justify-center mb-4">
            <div className="relative">
              <div className="w-16 h-16 rounded-2xl bg-error/10 flex items-center justify-center">
                <FiBook className="w-8 h-8 text-error/70" />
              </div>
              <div className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-error/20 flex items-center justify-center">
                <FiAlertCircle className="w-4 h-4 text-error" />
              </div>
            </div>
          </div>

          {/* Title */}
          <h3 className="text-center text-lg font-semibold text-base-content mb-2">
            Remove from Library?
          </h3>

          {/* Book title display */}
          <div className="bg-base-200/50 rounded-lg px-4 py-3 mb-4 border border-base-300/30">
            <p className="text-center text-base-content font-medium line-clamp-2">
              {book.title}
            </p>
            {book.author && (
              <p className="text-center text-sm text-base-content/60 mt-1">
                by {book.author}
              </p>
            )}
          </div>

          {/* Warning text */}
          <p className="text-center text-sm text-base-content/60 mb-6">
            This will permanently delete the book and all your reading progress.
          </p>

          {/* Actions */}
          <div className="flex gap-3">
            <button
              className="btn btn-ghost flex-1 border-base-300/50"
              onClick={handleClose}
              disabled={isDeleting}
            >
              Keep it
            </button>
            <button
              className={`btn flex-1 bg-error/90 hover:bg-error text-error-content border-0 ${
                isDeleting ? 'loading' : ''
              }`}
              onClick={handleConfirm}
              disabled={isDeleting}
            >
              {isDeleting ? '' : 'Delete'}
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
}
