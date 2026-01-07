'use client';

import { useEffect, useCallback, useState } from 'react';
import { useReaderStore } from '@/store/readerStore';
import { useSettingsStore } from '@/store/settingsStore';
import { storageService } from '@/lib/db';
import { translateParagraph } from '@/services/translationService';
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
  const [pendingIndices, setPendingIndices] = useState<Set<number>>(new Set());
  const [isLoading, setIsLoading] = useState(true);

  const { wordOverlayVisible, viewMode, setWordOverlayVisible } = useReaderStore();
  const { sourceLanguage, targetLanguage, autoTranslate, preloadPages } = useSettingsStore();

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

  // Auto-translate first few paragraphs
  useEffect(() => {
    if (!autoTranslate || !content || !book) return;

    const paragraphsToLoad = Math.min(preloadPages * 10, content.paragraphs.length);
    for (let i = 0; i < paragraphsToLoad; i++) {
      if (!translations.has(i) && !pendingIndices.has(i)) {
        translateParagraphAtIndex(i);
      }
    }
  }, [content, book, autoTranslate, preloadPages]);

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

  // Translate a paragraph
  const translateParagraphAtIndex = useCallback(async (index: number) => {
    if (!content || !book) return;
    if (translations.has(index) || pendingIndices.has(index)) return;

    const paragraph = content.paragraphs[index];
    if (!paragraph) return;

    // Mark as pending
    setPendingIndices(prev => new Set(prev).add(index));

    try {
      const translation = await translateParagraph(
        paragraph.originalText,
        book.sourceLanguage,
        book.targetLanguage
      );

      // Cache in IndexedDB
      await storageService.saveTranslation(bookId, index, translation);

      // Update state
      setTranslations(prev => {
        const next = new Map(prev);
        next.set(index, translation);
        return next;
      });
    } catch (error) {
      console.error(`Failed to translate paragraph ${index}:`, error);
    } finally {
      setPendingIndices(prev => {
        const next = new Set(prev);
        next.delete(index);
        return next;
      });
    }
  }, [content, book, bookId, translations, pendingIndices]);

  // Handle paragraph click (translate on demand)
  const handleParagraphClick = useCallback((index: number) => {
    translateParagraphAtIndex(index);
  }, [translateParagraphAtIndex]);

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
            pendingIndices={pendingIndices}
            showWordOverlay={wordOverlayVisible}
            side="original"
            onParagraphClick={!showSideBySide ? handleParagraphClick : undefined}
          />
        }
        rightContent={
          <ColumnView
            paragraphs={content.paragraphs}
            translations={translations}
            pendingIndices={pendingIndices}
            showWordOverlay={false}
            side="translation"
            onParagraphClick={handleParagraphClick}
          />
        }
      />
    </div>
  );
}
