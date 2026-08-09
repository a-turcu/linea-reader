'use client';

import { FiTrash2, FiBook } from 'react-icons/fi';
import type { Book } from '@/types/book';
import { SUPPORTED_LANGUAGES } from '@/store/settingsStore';

interface BookCardProps {
  book: Book;
  onOpen: (book: Book, rect: DOMRect) => void;
  onDelete: (book: Book) => void;
  isProcessing?: boolean;
  processingStatus?: string;
  isDev?: boolean;
  isTranslating?: boolean;
  onTranslateBook?: (book: Book) => void;
}

function getLang(code: string) {
  return SUPPORTED_LANGUAGES.find(l => l.code === code);
}

export default function BookCard({ book, onOpen, onDelete, isProcessing, processingStatus, isDev, isTranslating, onTranslateBook }: BookCardProps) {
  const progressPercent = Math.round(book.progress * 100);

  return (
    <div className="card bg-base-200 shadow-md hover:shadow-lg hover:-translate-y-1 transition-all duration-200 h-full relative">
      {/* Processing overlay */}
      {isProcessing && (
        <div className="absolute inset-0 z-10 bg-base-200/80 backdrop-blur-[1px] rounded-2xl flex flex-col items-center justify-center gap-2">
          <span className="loading loading-spinner loading-md text-primary"></span>
          <span className="text-xs text-base-content/60 font-medium">{processingStatus || 'Preparing book...'}</span>
        </div>
      )}

      <div className="card-body p-4 flex flex-col">
        {/* Book cover or icon placeholder */}
        <div
          className={`w-full h-40 bg-base-300 rounded-lg flex items-center justify-center transition-colors shrink-0 overflow-hidden ${isProcessing ? 'pointer-events-none' : 'cursor-pointer hover:bg-base-100'}`}
          onClick={(e) => {
            if (isProcessing) return;
            const cardRect = e.currentTarget.closest('.card')?.getBoundingClientRect();
            if (cardRect) onOpen(book, cardRect);
          }}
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
          className={`card-title text-sm mt-2 line-clamp-2 ${isProcessing ? 'pointer-events-none' : 'cursor-pointer hover:text-primary'}`}
          onClick={(e) => {
            if (isProcessing) return;
            const cardRect = e.currentTarget.closest('.card')?.getBoundingClientRect();
            if (cardRect) onOpen(book, cardRect);
          }}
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
        <div className="card-actions justify-between items-center mt-2">
          {isDev && !isProcessing && onTranslateBook && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onTranslateBook(book);
              }}
              disabled={isTranslating}
              className="text-xs px-2 py-1 rounded hover:bg-muted transition-colors disabled:opacity-50"
              title={isTranslating ? 'Translation in progress' : 'Translate entire book'}
            >
              {isTranslating ? 'Translating...' : 'Translate All'}
            </button>
          )}
          <div className="ml-auto">
            <button
              className="btn btn-ghost btn-xs text-error"
              disabled={isProcessing}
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
    </div>
  );
}
