'use client';

import { useEffect, useCallback, useState, useMemo, useRef } from 'react';
import { useReaderStore } from '@/store/readerStore';
import { storageService } from '@/lib/db';
import { translatePage } from '@/services/translationService';
import { calculatePages, getParagraphsForPage, getPreloadPages, type PageBoundary } from '@/lib/pagination';
import type { Book, BookContent, Paragraph } from '@/types/book';
import type { ParagraphTranslation, FlattenedSentence } from '@/types/translation';
import ReaderHeader from './ReaderHeader';
import PageView from './PageView';
import InterlinearView from './InterlinearView';
import PageNavigation from './PageNavigation';
import TranslationModal from './TranslationModal';

interface ReaderProps {
  bookId: string;
}

// Translation states for a page
type PageTranslationState = 'untranslated' | 'loading' | 'translated' | 'partial';

// Number of pages to pre-load ahead of current page
const PRELOAD_AHEAD = 2;
// Debounce delay for saving last page (ms)
const SAVE_PAGE_DEBOUNCE = 1000;

/**
 * Check if a paragraph translation has gaps (empty or missing sentences).
 * A gap is when the translation exists but the azure field is empty/missing.
 */
function hasTranslationGaps(translation: ParagraphTranslation): boolean {
  if (!translation.sentences || translation.sentences.length === 0) {
    return true;
  }
  return translation.sentences.some(s => !s.azure || s.azure.trim() === '');
}

export default function Reader({ bookId }: ReaderProps) {
  const [book, setBook] = useState<Book | null>(null);
  const [content, setContent] = useState<BookContent | null>(null);
  const [translations, setTranslations] = useState<Map<number, ParagraphTranslation>>(new Map());
  const [isLoading, setIsLoading] = useState(true);

  // Page state
  const [pages, setPages] = useState<PageBoundary[]>([]);
  const [currentPage, setCurrentPage] = useState(0);
  const [pageTranslationStates, setPageTranslationStates] = useState<Map<number, PageTranslationState>>(new Map());

  // Translation modal state
  const [isTranslationModalOpen, setIsTranslationModalOpen] = useState(false);

  // Track which pages are currently being translated (to prevent duplicate requests)
  const translatingPagesRef = useRef<Set<number>>(new Set());

  // AbortControllers for cancelling translation requests
  const abortControllersRef = useRef<Map<number, AbortController>>(new Map());

  // Debounce timer for saving last page
  const savePageTimerRef = useRef<NodeJS.Timeout | null>(null);

  const { translationHidden, setTranslationHidden, toggleTranslationHidden, viewMode, setViewMode } = useReaderStore();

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
              // Check translation status for this page
              let allTranslated = true;
              let hasAnyTranslation = false;
              let hasGaps = false;

              for (let j = range.start; j < range.end; j++) {
                const translation = cachedTranslations.get(j);
                if (!translation) {
                  allTranslated = false;
                } else {
                  hasAnyTranslation = true;
                  if (hasTranslationGaps(translation)) {
                    hasGaps = true;
                    allTranslated = false;
                  }
                }
              }

              // Determine state
              if (allTranslated && !hasGaps) {
                states.set(i, 'translated');
              } else if (hasAnyTranslation && hasGaps) {
                states.set(i, 'partial');
              } else {
                states.set(i, 'untranslated');
              }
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

  // Cancel translation requests for pages outside the current view window
  const cancelOutOfRangeRequests = useCallback((currentPageIdx: number) => {
    for (const [pageIdx, controller] of abortControllersRef.current) {
      // Keep current page and pages ahead within preload range
      if (pageIdx < currentPageIdx || pageIdx > currentPageIdx + PRELOAD_AHEAD) {
        console.log(`Cancelling translation for page ${pageIdx + 1} (out of range)`);
        controller.abort();
        abortControllersRef.current.delete(pageIdx);
        // Reset page state from 'loading' to 'untranslated'
        setPageTranslationStates(prev => {
          const next = new Map(prev);
          if (next.get(pageIdx) === 'loading') {
            next.set(pageIdx, 'untranslated');
          }
          return next;
        });
        translatingPagesRef.current.delete(pageIdx);
      }
    }
  }, []);

  // Translate a specific page (also retranslates partial pages with gaps)
  const translatePageContent = useCallback(async (pageIndex: number, forceRetranslate: boolean = false) => {
    if (!content || !book || !pages[pageIndex]) return;

    // Skip if currently translating
    if (translatingPagesRef.current.has(pageIndex)) return;

    const currentState = pageTranslationStates.get(pageIndex);

    // Skip if fully translated (unless forced or partial)
    if (!forceRetranslate && currentState === 'translated') return;

    const range = getParagraphsForPage(pages, pageIndex);
    if (!range) return;

    // If retranslating a partial page, clear its cached translations first
    if (forceRetranslate && currentState === 'partial') {
      console.log(`Clearing gaps for page ${pageIndex + 1} before retranslation...`);
      for (let j = range.start; j < range.end; j++) {
        const translation = translations.get(j);
        if (translation && hasTranslationGaps(translation)) {
          await storageService.deleteTranslation(bookId, j);
          setTranslations(prev => {
            const next = new Map(prev);
            next.delete(j);
            return next;
          });
        }
      }
    }

    // Create AbortController for this request
    const controller = new AbortController();
    abortControllersRef.current.set(pageIndex, controller);

    // Mark as loading
    translatingPagesRef.current.add(pageIndex);
    setPageTranslationStates(prev => new Map(prev).set(pageIndex, 'loading'));

    try {
      // Get paragraphs for this page (only untranslated ones if retranslating partial)
      let pageParagraphs = content.paragraphs
        .slice(range.start, range.end)
        .map(p => ({ index: p.index, text: p.originalText }));

      // If retranslating partial, only include paragraphs with gaps
      if (forceRetranslate && currentState === 'partial') {
        pageParagraphs = pageParagraphs.filter(p => {
          const trans = translations.get(p.index);
          return !trans || hasTranslationGaps(trans);
        });
      }

      const action = forceRetranslate ? 'Retranslating gaps for' : 'Translating';
      console.log(`${action} page ${pageIndex + 1} (${pageParagraphs.length} paragraphs)...`);

      // Translate with abort signal
      const results = await translatePage(
        pageParagraphs,
        book.sourceLanguage,
        book.targetLanguage,
        controller.signal,
        { bookTitle: book.title, pageNumber: pageIndex }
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
      // Check if this was an abort
      if (error instanceof Error && error.name === 'AbortError') {
        console.log(`Translation for page ${pageIndex + 1} was cancelled`);
        // Don't mark as untranslated - the state was already reset in cancelOutOfRangeRequests
        return;
      }
      console.error(`Failed to translate page ${pageIndex + 1}:`, error);
      setPageTranslationStates(prev => new Map(prev).set(pageIndex, 'untranslated'));
    } finally {
      translatingPagesRef.current.delete(pageIndex);
      abortControllersRef.current.delete(pageIndex);
    }
  }, [content, book, pages, bookId, pageTranslationStates]);

  // Translate current page and pre-load ahead (including partial pages with gaps)
  useEffect(() => {
    if (!content || !book || pages.length === 0) return;

    const pagesToLoad = getPreloadPages(pages, currentPage, PRELOAD_AHEAD);

    for (const pageIdx of pagesToLoad) {
      const state = pageTranslationStates.get(pageIdx);
      // Translate untranslated pages or retranslate partial pages (with gaps)
      if (state === 'untranslated' || state === 'partial') {
        translatePageContent(pageIdx, state === 'partial');
      }
    }
  }, [currentPage, pages, content, book, pageTranslationStates, translatePageContent]);

  // Handle page change
  const handlePageChange = useCallback((newPage: number) => {
    if (newPage < 0 || newPage >= pages.length) return;
    setCurrentPage(newPage);

    // Cancel out-of-range translation requests
    cancelOutOfRangeRequests(newPage);

    // Debounced save to IndexedDB
    if (savePageTimerRef.current) {
      clearTimeout(savePageTimerRef.current);
    }
    savePageTimerRef.current = setTimeout(() => {
      storageService.updateLastPage(bookId, newPage);
    }, SAVE_PAGE_DEBOUNCE);
  }, [pages.length, bookId, cancelOutOfRangeRequests]);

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

      // Translation hide toggle (for self-testing)
      if (e.key === 't' || e.key === 'T') {
        toggleTranslationHidden();
      }

      // View mode toggle
      if (e.key === 'v' || e.key === 'V') {
        setViewMode(viewMode === 'side-by-side' ? 'interlinear' : 'side-by-side');
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [currentPage, pages.length, handlePageChange, toggleTranslationHidden, viewMode, setViewMode]);

  // Cleanup save timer and abort controllers on unmount
  useEffect(() => {
    return () => {
      if (savePageTimerRef.current) {
        clearTimeout(savePageTimerRef.current);
      }
      // Abort all pending translation requests
      for (const controller of abortControllersRef.current.values()) {
        controller.abort();
      }
      abortControllersRef.current.clear();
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

  // Batch translate a range of pages
  const handleTranslateRange = useCallback(async (startPage: number, endPage: number) => {
    if (!content || !book) return;

    // Collect pages that need translation
    const pagesToTranslate: number[] = [];
    for (let i = startPage; i <= endPage; i++) {
      const state = pageTranslationStates.get(i);
      if (state !== 'translated' && state !== 'loading') {
        pagesToTranslate.push(i);
      }
    }

    if (pagesToTranslate.length === 0) return;

    // Translate pages sequentially to avoid overwhelming the server
    for (const pageIdx of pagesToTranslate) {
      // Check if still mounted/not cancelled
      if (!content || !book) break;

      await translatePageContent(pageIdx);
    }
  }, [content, book, pageTranslationStates, translatePageContent]);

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

      const translation = translations.get(paraIdx);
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
        });
      }
    }

    return result;
  }, [content, pages, currentPage, translations]);

  // Check if current page is loading
  const isCurrentPageLoading = pageTranslationStates.get(currentPage) === 'loading';

  // Find the last fully translated page (for end-of-content prompt)
  const lastTranslatedPage = useMemo(() => {
    for (let i = pages.length - 1; i >= 0; i--) {
      if (pageTranslationStates.get(i) === 'translated') {
        return i;
      }
    }
    return -1;
  }, [pages.length, pageTranslationStates]);

  // Show prompt when approaching untranslated content
  // Show when: we're within 1 page of the last translated page and there's more to translate
  const showTranslateMorePrompt = useMemo(() => {
    if (lastTranslatedPage < 0) return false;
    if (lastTranslatedPage >= pages.length - 1) return false; // All pages translated
    return currentPage >= lastTranslatedPage - 1;
  }, [currentPage, lastTranslatedPage, pages.length]);

  // Handle "translate more" click - opens modal
  const handleTranslateMore = useCallback(() => {
    setIsTranslationModalOpen(true);
  }, []);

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
        onOpenTranslateModal={() => setIsTranslationModalOpen(true)}
      />

      {/* Main content area */}
      <main className="flex-1 min-h-0 px-8 py-6 overflow-hidden">
        <div className={`${viewMode === 'interlinear' ? 'max-w-3xl' : 'max-w-6xl'} mx-auto h-full`}>
          {viewMode === 'interlinear' ? (
            <InterlinearView
              key={currentPage}
              sentences={currentPageSentences}
              isLoading={isCurrentPageLoading}
            />
          ) : (
            <PageView
              key={currentPage}
              sentences={currentPageSentences}
              isLoading={isCurrentPageLoading}
            />
          )}
        </div>
      </main>

      {/* End-of-content translation prompt */}
      {showTranslateMorePrompt && (
        <div className="px-8 py-2 bg-warning/10 border-t border-warning/20">
          <div className="max-w-6xl mx-auto flex items-center justify-between">
            <span className="text-sm text-warning-content">
              You're approaching untranslated content.
            </span>
            <button
              className="btn btn-sm btn-warning"
              onClick={handleTranslateMore}
            >
              Translate more pages
            </button>
          </div>
        </div>
      )}

      {/* Page navigation */}
      <PageNavigation
        currentPage={currentPage}
        pageCount={pages.length}
        onPageChange={handlePageChange}
        disabled={false}
      />

      {/* Translation modal */}
      <TranslationModal
        isOpen={isTranslationModalOpen}
        onClose={() => setIsTranslationModalOpen(false)}
        currentPage={currentPage}
        pages={pages}
        pageTranslationStates={pageTranslationStates}
        onTranslateRange={handleTranslateRange}
      />
    </div>
  );
}
