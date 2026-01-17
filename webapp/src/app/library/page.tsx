'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { FiPlus, FiSettings } from 'react-icons/fi';
import { useLibraryStore } from '@/store/libraryStore';
import { storageService } from '@/lib/db';
import type { Book, BookContent, Paragraph } from '@/types/book';
import { parseEpub } from '@/lib/epubParser';
import BookGrid from './components/BookGrid';
import ImportDialog from './components/ImportDialog';
import DeleteConfirmDialog from './components/DeleteConfirmDialog';

export default function LibraryPage() {
  const router = useRouter();
  const { books, setBooks, addBook, removeBook } = useLibraryStore();
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [bookToDelete, setBookToDelete] = useState<Book | null>(null);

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

  const handleDeleteBook = (book: Book) => {
    setBookToDelete(book);
  };

  const handleConfirmDelete = async (book: Book) => {
    try {
      await storageService.deleteBook(book.id);
      removeBook(book.id);
    } catch (error) {
      console.error('Failed to delete book:', error);
    }
  };

  const handleImport = async (
    file: File,
    title: string,
    sourceLanguage: string,
    targetLanguage: string
  ) => {
    try {
      const extension = file.name.split('.').pop()?.toLowerCase();
      let paragraphs: Paragraph[];
      let bookMetadata: Partial<Book> = {};

      if (extension === 'epub') {
        // Parse EPUB file
        console.log('[Import] Parsing EPUB file...');
        const parsed = await parseEpub(file);

        paragraphs = parsed.paragraphs;
        bookMetadata = {
          title: parsed.title || title,
          author: parsed.author,
          format: 'epub',
          coverImageUrl: parsed.coverImageUrl,
        };

        console.log(`[Import] Extracted ${paragraphs.length} paragraphs from EPUB`);
        const headingCount = paragraphs.filter(p => p.elementType === 'heading').length;
        console.log(`[Import] Found ${headingCount} headings`);
      } else {
        // Parse TXT file
        const text = await file.text();

        // Parse into paragraphs (split on double newlines)
        const rawParagraphs = text
          .split(/\n\s*\n/)
          .map(p => p.trim())
          .filter(p => p.length > 0);

        // Create paragraphs array
        paragraphs = rawParagraphs.map((text, index) => ({
          index,
          originalText: text,
          status: 'pending' as const,
        }));

        bookMetadata = { format: 'txt' };
      }

      // Create book metadata
      const book: Book = {
        id: crypto.randomUUID(),
        title: bookMetadata.title || title,
        author: bookMetadata.author,
        sourceLanguage,
        targetLanguage,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        progress: 0,
        paragraphCount: paragraphs.length,
        translationHidden: true, // Start with translation hidden for self-testing
        format: bookMetadata.format,
        coverImageUrl: bookMetadata.coverImageUrl,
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

      // Translation happens when the book is opened in the Reader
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

      {/* Delete confirmation dialog */}
      <DeleteConfirmDialog
        book={bookToDelete}
        isOpen={bookToDelete !== null}
        onClose={() => setBookToDelete(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
