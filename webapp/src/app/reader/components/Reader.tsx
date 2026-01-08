'use client';

import { useEffect, useCallback, useState } from 'react';
import { useReaderStore } from '@/store/readerStore';
import { storageService } from '@/lib/db';
import { translatePage } from '@/services/translationService';
import type { Book, BookContent } from '@/types/book';
import type { ParagraphTranslation } from '@/types/translation';
import ReaderHeader from './ReaderHeader';
import SyncedScrollContainer from './SyncedScrollContainer';
import ColumnView from './ColumnView';

interface ReaderProps {
  bookId: string;
}

export default function Reader({ bookId }: ReaderProps) {
  const [book, setBook] = useState<Book | null>(null);
  const [content, setContent] = useState<BookContent | null>(null);
  const [translations, setTranslations] = useState<Map<number, ParagraphTranslation>>(new Map());
  const [isTranslating, setIsTranslating] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  const { wordOverlayVisible, viewMode, setWordOverlayVisible } = useReaderStore();

  // Load book data
  useEffect(() => {
    async function loadBook() {
      setIsLoading(true);
      try {
        const [bookData, contentData] = await Promise.all([
          storageService.getBook(bookId),
          storageService.getBookContent(bookId)
        ]);

        if (bookData && contentData) {
          setBook(bookData);
          setContent(contentData);

          // Load cached translations
          const cachedTranslations = await storageService.getTranslationsBatch(
            bookId,
            0,
            contentData.paragraphs.length
          );
          setTranslations(cachedTranslations);
        }
      } catch (error) {
        console.error('Failed to load book:', error);
      } finally {
        setIsLoading(false);
      }
    }

    loadBook();
  }, [bookId]);

  // Batch translate all untranslated paragraphs on page
  const translateAllParagraphs = useCallback(async () => {
    if (!content || !book || isTranslating) return;

    // Collect all untranslated paragraphs
    const untranslatedParagraphs = content.paragraphs
      .filter(p => !translations.has(p.index))
      .map(p => ({ index: p.index, text: p.originalText }));

    if (untranslatedParagraphs.length === 0) return;

    setIsTranslating(true);

    try {
      console.log(`Batch translating ${untranslatedParagraphs.length} paragraphs...`);

      // Call batch translation
      const batchResults = await translatePage(
        untranslatedParagraphs,
        book.sourceLanguage,
        book.targetLanguage
      );

      // Cache all results in IndexedDB
      for (const [index, translation] of batchResults) {
        await storageService.saveTranslation(bookId, index, translation);
      }

      // Update state with all results
      setTranslations(prev => {
        const next = new Map(prev);
        for (const [index, translation] of batchResults) {
          next.set(index, translation);
        }
        return next;
      });

      console.log(`Batch translation complete: ${batchResults.size} paragraphs translated`);
    } catch (error) {
      console.error('Batch translation failed:', error);
    } finally {
      setIsTranslating(false);
    }
  }, [content, book, bookId, translations, isTranslating]);

  // Auto-translate on document load
  useEffect(() => {
    if (!content || !book) return;

    // Batch translate all paragraphs automatically when document opens
    translateAllParagraphs();
  }, [content, book, translateAllParagraphs]);

  // Keyboard handler for word overlay toggle
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'w' || e.key === 'W') {
        setWordOverlayVisible(!wordOverlayVisible);
      }
      if (e.key === 'Shift') {
        setWordOverlayVisible(true);
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Shift') {
        setWordOverlayVisible(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [wordOverlayVisible, setWordOverlayVisible]);

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <span className="loading loading-spinner loading-lg"></span>
      </div>
    );
  }

  if (!book || !content) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p className="text-error">Book not found</p>
      </div>
    );
  }

  const showSideBySide = viewMode === 'side-by-side';

  return (
    <div className="min-h-screen flex flex-col bg-base-100">
      <ReaderHeader title={book.title} />

      <SyncedScrollContainer
        showRight={showSideBySide}
        leftContent={
          <ColumnView
            paragraphs={content.paragraphs}
            translations={translations}
            isTranslating={isTranslating}
            showWordOverlay={wordOverlayVisible}
            side="original"
          />
        }
        rightContent={
          <ColumnView
            paragraphs={content.paragraphs}
            translations={translations}
            isTranslating={isTranslating}
            showWordOverlay={false}
            side="translation"
          />
        }
      />
    </div>
  );
}
