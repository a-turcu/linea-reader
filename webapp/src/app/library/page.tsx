'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { FiPlus, FiSettings } from 'react-icons/fi';
import { useLibraryStore } from '@/store/libraryStore';
import { storageService } from '@/lib/db';
import type { Book, BookContent, Paragraph } from '@/types/book';
import BookGrid from './components/BookGrid';
import ImportDialog from './components/ImportDialog';

export default function LibraryPage() {
  const router = useRouter();
  const { books, setBooks, addBook, removeBook } = useLibraryStore();
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  // Load books from IndexedDB on mount
  useEffect(() => {
    async function loadBooks() {
      try {
        const storedBooks = await storageService.getAllBooks();
        setBooks(storedBooks);
      } catch (error) {
        console.error('Failed to load books:', error);
      } finally {
        setIsLoading(false);
      }
    }
    loadBooks();
  }, [setBooks]);

  const handleOpenBook = (book: Book) => {
    router.push(`/reader?bookId=${book.id}`);
  };

  const handleDeleteBook = async (book: Book) => {
    if (confirm(`Delete "${book.title}"? This cannot be undone.`)) {
      try {
        await storageService.deleteBook(book.id);
        removeBook(book.id);
      } catch (error) {
        console.error('Failed to delete book:', error);
      }
    }
  };

  const handleImport = async (
    file: File,
    title: string,
    sourceLanguage: string,
    targetLanguage: string
  ) => {
    try {
      // Read file content
      const text = await file.text();

      // Parse into paragraphs (split on double newlines or single newlines for TXT)
      const rawParagraphs = text
        .split(/\n\s*\n/)
        .map(p => p.trim())
        .filter(p => p.length > 0);

      // Create paragraphs array
      const paragraphs: Paragraph[] = rawParagraphs.map((text, index) => ({
        index,
        originalText: text,
        status: 'pending' as const
      }));

      // Create book metadata
      const book: Book = {
        id: crypto.randomUUID(),
        title,
        sourceLanguage,
        targetLanguage,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        progress: 0,
        paragraphCount: paragraphs.length
      };

      // Create book content
      const content: BookContent = {
        bookId: book.id,
        paragraphs
      };

      // Save to IndexedDB
      await storageService.saveBook(book);
      await storageService.saveBookContent(content);

      // Update store
      addBook(book);
    } catch (error) {
      console.error('Failed to import file:', error);
      alert('Failed to import file. Please try again.');
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <span className="loading loading-spinner loading-lg"></span>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-base-100">
      {/* Header */}
      <header className="navbar bg-base-200 px-4">
        <div className="flex-1">
          <h1 className="text-xl font-bold">Interlinear Reader</h1>
        </div>
        <div className="flex-none gap-2">
          <button
            className="btn btn-primary btn-sm"
            onClick={() => setIsImportOpen(true)}
          >
            <FiPlus className="w-4 h-4" />
            Import
          </button>
          <button className="btn btn-ghost btn-sm btn-circle">
            <FiSettings className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Main content */}
      <main className="container mx-auto p-4">
        <BookGrid
          books={books}
          onOpenBook={handleOpenBook}
          onDeleteBook={handleDeleteBook}
        />
      </main>

      {/* Import dialog */}
      <ImportDialog
        isOpen={isImportOpen}
        onClose={() => setIsImportOpen(false)}
        onImport={handleImport}
      />
    </div>
  );
}
