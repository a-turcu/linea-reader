'use client';

import { FiTrash2, FiBook } from 'react-icons/fi';
import type { Book } from '@/types/book';

interface BookCardProps {
  book: Book;
  onOpen: (book: Book) => void;
  onDelete: (book: Book) => void;
}

export default function BookCard({ book, onOpen, onDelete }: BookCardProps) {
  const progressPercent = Math.round(book.progress * 100);

  return (
    <div className="card bg-base-200 shadow-md hover:shadow-lg transition-shadow">
      <div className="card-body p-4">
        {/* Book icon placeholder */}
        <div
          className="w-full h-32 bg-base-300 rounded-lg flex items-center justify-center cursor-pointer hover:bg-base-100 transition-colors"
          onClick={() => onOpen(book)}
        >
          <FiBook className="w-12 h-12 text-base-content/30" />
        </div>

        {/* Title and author */}
        <h3
          className="card-title text-sm mt-2 cursor-pointer hover:text-primary line-clamp-2"
          onClick={() => onOpen(book)}
        >
          {book.title}
        </h3>
        {book.author && (
          <p className="text-xs text-base-content/60">{book.author}</p>
        )}

        {/* Language badge */}
        <div className="flex gap-1 mt-1">
          <span className="badge badge-sm badge-outline">
            {book.sourceLanguage.toUpperCase()} → {book.targetLanguage.toUpperCase()}
          </span>
        </div>

        {/* Progress bar */}
        <div className="mt-2">
          <div className="flex justify-between text-xs text-base-content/60 mb-1">
            <span>Progress</span>
            <span>{progressPercent}%</span>
          </div>
          <progress
            className="progress progress-primary w-full"
            value={progressPercent}
            max="100"
          />
        </div>

        {/* Actions */}
        <div className="card-actions justify-end mt-2">
          <button
            className="btn btn-ghost btn-xs text-error"
            onClick={(e) => {
              e.stopPropagation();
              onDelete(book);
            }}
          >
            <FiTrash2 className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
