'use client';

import { useEffect, useCallback, useState, useMemo } from 'react';
import { useReaderStore } from '@/store/readerStore';
import { storageService } from '@/lib/db';
import { translatePage } from '@/services/translationService';
import type { Book, BookContent } from '@/types/book';
import type { ParagraphTranslation, FlattenedSentence } from '@/types/translation';
import ReaderHeader from './ReaderHeader';
import SentenceGridView from './SentenceGridView';

interface ReaderProps {
  bookId: string;
}

export default function Reader({ bookId }: ReaderProps) {
  const [book, setBook] = useState<Book | null>(null);
  const [content, setContent] = useState<BookContent | null>(null);
  const [translations, setTranslations] = useState<Map<number, ParagraphTranslation>>(new Map());
  const [isTranslating, setIsTranslating] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  const { wordOverlayVisible, setWordOverlayVisible, viewMode } = useReaderStore();

  // Load book data - all IndexedDB reads in parallel
  useEffect(() => {
    async function loadBook() {
      setIsLoading(true);
      try {
        // Parallel load all data at once - don't wait for content to load translations
        const [bookData, contentData, cachedTranslations] = await Promise.all([
          storageService.getBook(bookId),
          storageService.getBookContent(bookId),
          storageService.getAllTranslationsForBook(bookId)
        ]);

        if (bookData && contentData) {
          setBook(bookData);
          setContent(contentData);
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

  // Auto-translate only if NO cached translations exist (for dev: skip if already cached)
  useEffect(() => {
    // Wait until loading is complete (cached translations have been loaded)
    if (isLoading || !content || !book) return;

    // Only auto-translate if there are zero cached translations
    // This prevents re-translating on every page refresh during development
    // Use the retranslate button to force re-translation
    if (translations.size === 0) {
      translateAllParagraphs();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoading, content, book]); // Intentionally exclude translations and translateAllParagraphs to prevent re-running when they change

  // Retranslate handler - clears cache and re-translates
  const handleRetranslate = useCallback(async () => {
    if (!content || !book || isTranslating) return;

    // Clear all cached translations from IndexedDB
    await storageService.clearAllTranslations(bookId);

    // Clear state
    setTranslations(new Map());

    // Re-translate
    setIsTranslating(true);
    try {
      const allParagraphs = content.paragraphs.map(p => ({ index: p.index, text: p.originalText }));

      const batchResults = await translatePage(
        allParagraphs,
        book.sourceLanguage,
        book.targetLanguage
      );

      // Cache all results
      for (const [index, translation] of batchResults) {
        await storageService.saveTranslation(bookId, index, translation);
      }

      setTranslations(batchResults);
    } catch (error) {
      console.error('Retranslation failed:', error);
    } finally {
      setIsTranslating(false);
    }
  }, [content, book, bookId, isTranslating]);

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

  // Flatten paragraphs into sentence-level array for grid layout
  const flattenedSentences = useMemo((): FlattenedSentence[] => {
    if (!content) return [];

    const result: FlattenedSentence[] = [];
    let globalIdx = 0;

    content.paragraphs.forEach((paragraph, paragraphIdx) => {
      const translation = translations.get(paragraphIdx);

      if (translation && translation.sentences.length > 0) {
        // We have translation data - use sentences from translation
        translation.sentences.forEach((sentence, localSentenceIdx) => {
          result.push({
            globalIdx: globalIdx++,
            paragraphIdx,
            localSentenceIdx,
            sentence,
            isFirstInParagraph: localSentenceIdx === 0,
            isLastInParagraph: localSentenceIdx === translation.sentences.length - 1,
          });
        });
      } else {
        // No translation yet - create placeholder with original text
        // Treat entire paragraph as one "sentence" for now
        result.push({
          globalIdx: globalIdx++,
          paragraphIdx,
          localSentenceIdx: 0,
          sentence: null,
          originalText: paragraph.originalText,
          isFirstInParagraph: true,
          isLastInParagraph: true,
        });
      }
    });

    return result;
  }, [content, translations]);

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

  return (
    <div className="h-screen flex flex-col bg-base-100">
      <ReaderHeader title={book.title} onRetranslate={handleRetranslate} isTranslating={isTranslating} />

      {/* Main content area - let SentenceGridView handle scrolling for virtualization */}
      <main className="flex-1 min-h-0 px-8 py-6">
        <div className="max-w-6xl mx-auto h-full">
          <SentenceGridView
            sentences={flattenedSentences}
            isTranslating={isTranslating}
            showWordOverlay={wordOverlayVisible}
            viewMode={viewMode}
          />
        </div>
      </main>
    </div>
  );
}
