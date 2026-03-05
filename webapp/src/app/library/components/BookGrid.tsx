'use client';

import type { Book } from '@/types/book';
import BookCard from './BookCard';

interface BookGridProps {
  books: Book[];
  onOpenBook: (book: Book) => void;
  onDeleteBook: (book: Book) => void;
  processingBookIds?: Set<string>;
  processingStatus?: Map<string, string>;
}

export default function BookGrid({ books, onOpenBook, onDeleteBook, processingBookIds, processingStatus }: BookGridProps) {
  if (books.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-base-content/60">
        <div className="text-6xl mb-4">📚</div>
        <p className="text-lg">No books in your library</p>
        <p className="text-sm">Import to get started</p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
      {books.map((book) => (
        <BookCard
          key={book.id}
          book={book}
          onOpen={onOpenBook}
          onDelete={onDeleteBook}
          isProcessing={processingBookIds?.has(book.id) ?? false}
          processingStatus={processingStatus?.get(book.id)}
        />
      ))}
    </div>
  );
}
