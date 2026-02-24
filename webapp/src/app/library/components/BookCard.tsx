'use client';

import { FiTrash2, FiBook } from 'react-icons/fi';
import type { Book } from '@/types/book';
import { SUPPORTED_LANGUAGES } from '@/store/settingsStore';

interface BookCardProps {
  book: Book;
  onOpen: (book: Book) => void;
  onDelete: (book: Book) => void;
}

function getLang(code: string) {
  return SUPPORTED_LANGUAGES.find(l => l.code === code);
}

export default function BookCard({ book, onOpen, onDelete }: BookCardProps) {
  const progressPercent = Math.round(book.progress * 100);

  return (
    <div className="card bg-base-200 shadow-md hover:shadow-lg transition-shadow h-full">
      <div className="card-body p-4 flex flex-col">
        {/* Book cover or icon placeholder */}
        <div
          className="w-full h-40 bg-base-300 rounded-lg flex items-center justify-center cursor-pointer hover:bg-base-100 transition-colors shrink-0 overflow-hidden"
          onClick={() => onOpen(book)}
        >
          {book.coverImageUrl ? (
            <img
              src={book.coverImageUrl}
              alt={book.title}
              className="h-full object-contain"
            />
          ) : (
            <FiBook className="w-12 h-12 text-base-content/30" />
          )}
        </div>

        {/* Title and author */}
        <h3
          className="card-title text-sm mt-2 cursor-pointer hover:text-primary line-clamp-2"
          onClick={() => onOpen(book)}
        >
          {book.title}
        </h3>
        <p className="text-xs text-base-content/60">
          {book.author || (book.format === 'txt' ? 'Uploaded text' : 'Unknown author')}
        </p>

        {/* Spacer to push bottom content down */}
        <div className="flex-1" />

        {/* Language badge */}
        <div className="flex gap-1 mt-1">
          <span className="badge badge-sm badge-outline gap-1.5">
            {(() => {
              const lang = getLang(book.sourceLanguage);
              if (!lang) return book.sourceLanguage.toUpperCase();
              return <><span className={`fi fi-${lang.flagCode}`} /> {lang.name}</>;
            })()}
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
