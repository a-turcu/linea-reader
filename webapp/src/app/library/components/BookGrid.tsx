'use client';

import type { Book } from '@/types/book';
import BookCard from './BookCard';

interface BookGridProps {
  books: Book[];
  onOpenBook: (book: Book, rect: DOMRect) => void;
  onDeleteBook: (book: Book) => void;
  processingStatus?: Map<string, string>;
  isSearchResult?: boolean;
  animate?: boolean;
  isDev?: boolean;
  onTranslateBook?: (book: Book) => void;
  translatingBookIds?: Set<string>;
}

export default function BookGrid({ books, onOpenBook, onDeleteBook, processingStatus, isSearchResult, animate, isDev, onTranslateBook, translatingBookIds }: BookGridProps) {
  if (books.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-base-content/60">
        <p className="text-lg">{isSearchResult ? 'No books found' : 'No books in your library'}</p>
        {!isSearchResult && <p className="text-sm">Import to get started</p>}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
      {books.map((book, index) => (
        <div
          key={book.id}
          className={animate ? 'animate-book-rise' : undefined}
          style={animate ? {
            opacity: 0,
            animation: 'bookCardRise 350ms ease-out forwards',
            animationDelay: `${index * 40}ms`,
          } : undefined}
        >
          <BookCard
            book={book}
            onOpen={onOpenBook}
            onDelete={onDeleteBook}
            isProcessing={(book.processing ?? false) || (processingStatus?.has(book.id) ?? false)}
            processingStatus={processingStatus?.get(book.id)}
            isDev={isDev}
            isTranslating={translatingBookIds?.has(book.id)}
            onTranslateBook={onTranslateBook}
          />
        </div>
      ))}
    </div>
  );
}
