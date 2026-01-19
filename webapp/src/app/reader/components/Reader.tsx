'use client';

import { useEffect, useCallback, useState, useMemo, useRef } from 'react';
import { useReaderStore } from '@/store/readerStore';
import { storageService } from '@/lib/db';
import { translatePage } from '@/services/translationService';
import { calculatePages, getParagraphsForPage, getPreloadPages, type PageBoundary } from '@/lib/pagination';
import { shouldTranslateElement } from '@/lib/translationFilter';
import type { Book, BookContent, Paragraph } from '@/types/book';
import type { ParagraphTranslation, FlattenedSentence } from '@/types/translation';
import ReaderHeader from './ReaderHeader';
import PageView from './PageView';
import PageNavigation from './PageNavigation';

interface ReaderProps {
  bookId: string;
}

// Translation states for a page
type PageTranslationState = 'untranslated' | 'loading' | 'translated';

// Number of pages to pre-load ahead of current page
const PRELOAD_AHEAD = 2;
// Debounce delay for saving last page (ms)
const SAVE_PAGE_DEBOUNCE = 1000;

export default function Reader({ bookId }: ReaderProps) {
  const [book, setBook] = useState<Book | null>(null);
  const [content, setContent] = useState<BookContent | null>(null);
  const [translations, setTranslations] = useState<Map<number, ParagraphTranslation>>(new Map());
  const [isLoading, setIsLoading] = useState(true);

  // Page state
  const [pages, setPages] = useState<PageBoundary[]>([]);
  const [currentPage, setCurrentPage] = useState(0);
  const [pageTranslationStates, setPageTranslationStates] = useState<Map<number, PageTranslationState>>(new Map());

  // Track which pages are currently being translated (to prevent duplicate requests)
  const translatingPagesRef = useRef<Set<number>>(new Set());

  // Debounce timer for saving last page
  const savePageTimerRef = useRef<NodeJS.Timeout | null>(null);

  const { wordOverlayVisible, setWordOverlayVisible, translationHidden, setTranslationHidden, toggleTranslationHidden } = useReaderStore();

  // Load book data
  useEffect(() => {
    async function loadBook() {
      setIsLoading(true);
      try {
        const [bookData, contentData, cachedTranslations] = await Promise.all([
          storageService.getBook(bookId),
          storageService.getBookContent(bookId),
          storageService.getAllTranslationsForBook(bookId)
        ]);

        if (bookData && contentData) {
          setBook(bookData);
          setContent(contentData);
          setTranslations(cachedTranslations);

          // Calculate pages
          const calculatedPages = calculatePages(contentData.paragraphs);
          setPages(calculatedPages);

          // Restore last page or start at 0
          const lastPage = bookData.lastPage ?? 0;
          const validPage = Math.min(lastPage, calculatedPages.length - 1);
          setCurrentPage(Math.max(0, validPage));

          // Restore translation hidden state (default to true for new books)
          setTranslationHidden(bookData.translationHidden ?? true);

          // Initialize translation states based on cached translations
          const states = new Map<number, PageTranslationState>();
          for (let i = 0; i < calculatedPages.length; i++) {
            const range = getParagraphsForPage(calculatedPages, i);
            if (range) {
              // Check if all translatable paragraphs in this page are translated
              // Use paragraph.index (not array position) since translations are keyed by index
              // Non-translatable elements (metadata, numeric headings) don't need translations
              let allTranslated = true;
              for (let j = range.start; j < range.end; j++) {
                const para = contentData.paragraphs[j];
                // Only check translation for elements that should be translated
                if (shouldTranslateElement(para.elementType, para.originalText)) {
                  if (!cachedTranslations.has(para.index)) {
                    allTranslated = false;
                    break;
                  }
                }
              }
              states.set(i, allTranslated ? 'translated' : 'untranslated');
            }
          }
          setPageTranslationStates(states);
        }
      } catch (error) {
        console.error('Failed to load book:', error);
      } finally {
        setIsLoading(false);
      }
    }

    loadBook();
  }, [bookId]);

  // Translate a specific page
  const translatePageContent = useCallback(async (pageIndex: number) => {
    if (!content || !book || !pages[pageIndex]) return;

    // Skip if already translated or currently translating
    if (translatingPagesRef.current.has(pageIndex)) return;
    if (pageTranslationStates.get(pageIndex) === 'translated') return;

    const range = getParagraphsForPage(pages, pageIndex);
    if (!range) return;

    // Mark as loading
    translatingPagesRef.current.add(pageIndex);
    setPageTranslationStates(prev => new Map(prev).set(pageIndex, 'loading'));

    try {
      // Get paragraphs for this page with element type info
      // Filter to only include translatable elements
      const allParagraphs = content.paragraphs.slice(range.start, range.end);
      const pageParagraphs = allParagraphs
        .filter(p => shouldTranslateElement(p.elementType, p.originalText))
        .map(p => ({
          index: p.index,
          text: p.originalText,
          elementType: p.elementType,
        }));

      // Skip API call if no translatable paragraphs
      if (pageParagraphs.length === 0) {
        setPageTranslationStates(prev => new Map(prev).set(pageIndex, 'translated'));
        translatingPagesRef.current.delete(pageIndex);
        return;
      }

      console.log(`Translating page ${pageIndex + 1} (${pageParagraphs.length} paragraphs)...`);

      // Translate
      const results = await translatePage(
        pageParagraphs,
        book.sourceLanguage,
        book.targetLanguage
      );

      // Update translations state
      setTranslations(prev => {
        const next = new Map(prev);
        for (const [index, translation] of results) {
          next.set(index, translation);
        }
        return next;
      });

      // Cache results
      for (const [index, translation] of results) {
        await storageService.saveTranslation(bookId, index, translation);
      }

      // Mark as translated
      setPageTranslationStates(prev => new Map(prev).set(pageIndex, 'translated'));

      // Log timing if available
      const firstResult = results.values().next().value;
      if (firstResult?.timing) {
        console.log(`Page ${pageIndex + 1} complete | LLM: ${firstResult.timing.llm_ms}ms | Align: ${firstResult.timing.alignment_ms}ms`);
      }
    } catch (error) {
      console.error(`Failed to translate page ${pageIndex + 1}:`, error);
      setPageTranslationStates(prev => new Map(prev).set(pageIndex, 'untranslated'));
    } finally {
      translatingPagesRef.current.delete(pageIndex);
    }
  }, [content, book, pages, bookId, pageTranslationStates]);

  // Translate current page and pre-load ahead
  useEffect(() => {
    if (!content || !book || pages.length === 0) return;

    const pagesToLoad = getPreloadPages(pages, currentPage, PRELOAD_AHEAD);

    for (const pageIdx of pagesToLoad) {
      const state = pageTranslationStates.get(pageIdx);
      if (state !== 'translated' && state !== 'loading') {
        translatePageContent(pageIdx);
      }
    }
  }, [currentPage, pages, content, book, pageTranslationStates, translatePageContent]);

  // Handle page change
  const handlePageChange = useCallback((newPage: number) => {
    if (newPage < 0 || newPage >= pages.length) return;
    setCurrentPage(newPage);

    // Debounced save to IndexedDB
    if (savePageTimerRef.current) {
      clearTimeout(savePageTimerRef.current);
    }
    savePageTimerRef.current = setTimeout(() => {
      storageService.updateLastPage(bookId, newPage);
    }, SAVE_PAGE_DEBOUNCE);
  }, [pages.length, bookId]);

  // Keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Navigation keys
      if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault();
        handlePageChange(currentPage + 1);
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        handlePageChange(currentPage - 1);
      } else if (e.key === 'Home') {
        e.preventDefault();
        handlePageChange(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        handlePageChange(pages.length - 1);
      }

      // Word overlay toggle
      if (e.key === 'w' || e.key === 'W') {
        setWordOverlayVisible(!wordOverlayVisible);
      }
      if (e.key === 'Shift') {
        setWordOverlayVisible(true);
      }

      // Translation hide toggle (for self-testing)
      if (e.key === 't' || e.key === 'T') {
        toggleTranslationHidden();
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
  }, [currentPage, pages.length, handlePageChange, wordOverlayVisible, setWordOverlayVisible, toggleTranslationHidden]);

  // Cleanup save timer on unmount
  useEffect(() => {
    return () => {
      if (savePageTimerRef.current) {
        clearTimeout(savePageTimerRef.current);
      }
    };
  }, []);

  // Save translation hidden state when it changes
  useEffect(() => {
    if (book) {
      storageService.updateTranslationHidden(bookId, translationHidden);
    }
  }, [bookId, book, translationHidden]);

  // Retranslate handler - clears cache and re-translates current page
  const handleRetranslate = useCallback(async () => {
    if (!content || !book) return;

    // Clear all cached translations
    await storageService.clearAllTranslations(bookId);
    setTranslations(new Map());

    // Reset all page states
    const states = new Map<number, PageTranslationState>();
    for (let i = 0; i < pages.length; i++) {
      states.set(i, 'untranslated');
    }
    setPageTranslationStates(states);

    // Current page will be re-translated by the useEffect
  }, [content, book, bookId, pages.length]);

  // Get flattened sentences for current page
  const currentPageSentences = useMemo((): FlattenedSentence[] => {
    if (!content || pages.length === 0) return [];

    const range = getParagraphsForPage(pages, currentPage);
    if (!range) return [];

    const result: FlattenedSentence[] = [];
    let globalIdx = 0;

    for (let paraIdx = range.start; paraIdx < range.end; paraIdx++) {
      const paragraph = content.paragraphs[paraIdx];
      if (!paragraph) continue;

      const translation = translations.get(paragraph.index);
      const isFirst = paraIdx === range.start;
      const isLast = paraIdx === range.end - 1;

      if (translation && translation.sentences.length > 0) {
        translation.sentences.forEach((sentence, localSentenceIdx) => {
          result.push({
            globalIdx: globalIdx++,
            paragraphIdx: paraIdx,
            localSentenceIdx,
            sentence,
            isFirstInParagraph: localSentenceIdx === 0,
            isLastInParagraph: localSentenceIdx === translation.sentences.length - 1,
            elementType: paragraph.elementType,
            headingLevel: paragraph.headingLevel,
          });
        });
      } else {
        // No translation yet - create placeholder
        result.push({
          globalIdx: globalIdx++,
          paragraphIdx: paraIdx,
          localSentenceIdx: 0,
          sentence: null,
          originalText: paragraph.originalText,
          isFirstInParagraph: true,
          isLastInParagraph: true,
          elementType: paragraph.elementType,
          headingLevel: paragraph.headingLevel,
        });
      }
    }

    return result;
  }, [content, pages, currentPage, translations]);

  // Check if current page is loading
  const isCurrentPageLoading = pageTranslationStates.get(currentPage) === 'loading';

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
      <ReaderHeader
        title={book.title}
        onRetranslate={handleRetranslate}
        isTranslating={isCurrentPageLoading}
      />

      {/* Main content area */}
      <main className="flex-1 min-h-0 px-8 py-6 overflow-hidden">
        <div className="max-w-6xl mx-auto h-full">
          <PageView
            key={currentPage}
            sentences={currentPageSentences}
            showWordOverlay={wordOverlayVisible}
            isLoading={isCurrentPageLoading}
          />
        </div>
      </main>

      {/* Page navigation */}
      <PageNavigation
        currentPage={currentPage}
        pageCount={pages.length}
        onPageChange={handlePageChange}
        disabled={false}
      />
    </div>
  );
}
