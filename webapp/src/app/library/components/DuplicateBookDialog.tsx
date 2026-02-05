'use client';

import { FiX, FiBookOpen } from 'react-icons/fi';
import type { Book } from '@/types/book';

interface DuplicateBookDialogProps {
  book: Book | null;
  isOpen: boolean;
  onClose: () => void;
  onOpenBook: (book: Book) => void;
}

export default function DuplicateBookDialog({
  book,
  isOpen,
  onClose,
  onOpenBook,
}: DuplicateBookDialogProps) {
  if (!isOpen || !book) return null;

  return (
    <dialog className="modal modal-open">
      <div className="modal-box">
        <button
          className="btn btn-sm btn-circle btn-ghost absolute right-2 top-2"
          onClick={onClose}
        >
          <FiX className="w-4 h-4" />
        </button>

        <h3 className="font-bold text-lg mb-4">Book Already in Library</h3>

        <p className="mb-4">
          This book is already in your library:
        </p>

        <div className="bg-base-200 rounded-lg p-4 mb-4">
          <p className="font-medium">{book.title}</p>
          {book.author && (
            <p className="text-sm text-base-content/70">by {book.author}</p>
          )}
        </div>

        <div className="modal-action">
          <button className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn btn-primary"
            onClick={() => onOpenBook(book)}
          >
            <FiBookOpen className="w-4 h-4" />
            Open Book
          </button>
        </div>
      </div>
      <form method="dialog" className="modal-backdrop">
        <button onClick={onClose}>close</button>
      </form>
    </dialog>
  );
}
