'use client';

import { useEffect, useCallback, useState, useMemo, useRef } from 'react';

import type { Book, BookContent, Paragraph, TOCItem } from '@/types/book';
import type { ParagraphTranslation, FlattenedSentence } from '@/types/translation';
import { useReaderStore } from '@/store/readerStore';
import { useLibraryStore } from '@/store/libraryStore';
import { translatePage, translatePageFast, alignTranslations, warmupServer } from '@/services/translationService';
import { storageService, reconstituteMaps } from '@/lib/db';
import { updateReadingProgress, downloadBookContentFromStorage, downloadTranslationsFromStorage, syncTranslationsToStorage } from '@/lib/db/actions';
import { calculatePages, getParagraphsForPage, getPreloadPages, type PageBoundary } from '@/lib/pagination';
import { buildTocMapping, type TOCMapping } from '@/lib/tocMapping';
import { trackEvent } from '@/lib/analytics';

import ReaderHeader from './ReaderHeader';
import SidebarMenu from './SidebarMenu';
import PageView from './PageView';
import InterlinearView from './InterlinearView';
import PageNavigation from './PageNavigation';
import TranslationModal from './TranslationModal';
import TranslationProgress from './TranslationProgress';
import ReaderTutorial from './ReaderTutorial';
import DefinitionPanel from './DefinitionPanel';
import WordSummaryPanel from './WordSummaryPanel';
import { useAutoHide } from '../hooks/useAutoHide';
import { useFullscreen } from '../hooks/useFullscreen';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { useOnboardingStore } from '@/store/onboardingStore';
import { useDefinitionStore } from '@/store/definitionStore';
import { useVocabularyStore } from '@/store/vocabularyStore';

interface ReaderProps {
  bookId: string;
}

// Translation states for a page
type PageTranslationState =
  | 'untranslated'   // No translation
  | 'translating'    // LLM in progress
  | 'translated'     // Has translation, no alignment
  | 'aligning'       // Alignment in progress
  | 'complete'       // Fully done (translation + alignment)
  | 'partial';       // Some sentences failed

// Debounce delay for saving last page (ms)
const SAVE_PAGE_DEBOUNCE = 1000;

// Number of pages to translate at once when user requests translation
const PAGES_PER_BATCH = 5;

// Duration of the view-mode merge transition (close → switch → open)
const VIEW_TRANSITION_MS = 300;

/**
 * Check if a paragraph translation has gaps (empty or missing sentences).
 * A gap is when the translation exists but the t4t field is empty/missing.
 */
function hasTranslationGaps(translation: ParagraphTranslation): boolean {
  if (!translation.sentences || translation.sentences.length === 0) {
    return true;
  }
  return translation.sentences.some(s => !s.t4t || s.t4t.trim() === '');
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

  // Quota exceeded state
  const [quotaExceeded, setQuotaExceeded] = useState(false);

  // Translation warning state (partial results)
  const [translationWarning, setTranslationWarning] = useState<string | null>(null);

  // Sidebar state
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [toc, setToc] = useState<TOCItem[]>([]);
  const [tocMapping, setTocMapping] = useState<Map<number, TOCMapping>>(new Map());

  // Content start skip banner
  const [showSkipBanner, setShowSkipBanner] = useState(false);
  const [contentStartPage, setContentStartPage] = useState(0);

  // Translation activity for header progress indicator
  const [translationActivity, setTranslationActivity] = useState<{
    pageIndex: number;
    phase: 'translating' | 'aligning';
  } | null>(null);

  // Sync activity for download/upload progress indicator
  const [syncActivity, setSyncActivity] = useState<{
    phase: 'downloading' | 'uploading';
    detail?: string;
  } | null>(null);

  // Word summary panel
  const [isWordSummaryOpen, setIsWordSummaryOpen] = useState(false);

  // Track which pages are currently being translated (to prevent duplicate requests)
  const translatingPagesRef = useRef<Set<number>>(new Set());



  // Debounce timer for saving last page
  const savePageTimerRef = useRef<NodeJS.Timeout | null>(null);
  const currentPageRef = useRef(0);
  const pagesLengthRef = useRef(0);


  // Track paragraph indices translated in this session but not yet synced to Storage
  const unsyncedTranslationsRef = useRef<Set<number>>(new Set());

  // Analytics: session tracking
  const sessionStartRef = useRef<number>(Date.now());
  const pagesViewedInSessionRef = useRef<Set<number>>(new Set());

  // Analytics: time-in-mode tracking
  const viewModeStartRef = useRef<number>(Date.now());
  const translationHiddenStartRef = useRef<number>(Date.now());

  // Guard to auto-translate only once on mount

  const { translationHidden, setTranslationHidden, toggleTranslationHidden, viewMode, setViewMode } = useReaderStore();
  const bgStatus = useLibraryStore(s => s.backgroundStatus.get(bookId) ?? null);
  const { topVisible, bottomVisible, topBarProps, bottomBarProps } = useAutoHide();
  const { isFullscreen, toggleFullscreen } = useFullscreen();

  const prefersReducedMotion = useReducedMotion();

  // Mount fade-in for smooth transition from library zoom (skip if reduced motion)
  const [mounted, setMounted] = useState(prefersReducedMotion);
  useEffect(() => {
    if (!prefersReducedMotion) {
      requestAnimationFrame(() => setMounted(true));
    }
  }, [prefersReducedMotion]);

  const { readerTutorialSeen, readerTutorialRunning, startReaderTutorial } = useOnboardingStore();

  // Force toolbars visible during tutorial so tooltips can point at buttons
  const effectiveTopVisible = topVisible || readerTutorialRunning;
  const effectiveBottomVisible = bottomVisible || readerTutorialRunning;

  // View transition merge state
  const [viewClipPath, setViewClipPath] = useState('inset(0 0)');
  const [renderedViewMode, setRenderedViewMode] = useState(viewMode);
  const prevViewModeRef = useRef(viewMode);

  // Merge transition: close from sides to center, switch content, open from center
  useEffect(() => {
    if (viewMode !== prevViewModeRef.current) {
      const now = Date.now();
      const durationMs = now - viewModeStartRef.current;
      viewModeStartRef.current = now;
      const previousMode = prevViewModeRef.current;
      prevViewModeRef.current = viewMode;
      trackEvent('view_mode_changed', { mode: viewMode, previousMode, durationInPreviousModeMs: durationMs });
      // Close toward center
      setViewClipPath('inset(0 50%)');
      const timer = setTimeout(() => {
        // Switch content
        setRenderedViewMode(viewMode);
        // Double rAF ensures browser paints closed state before opening
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            setViewClipPath('inset(0 0)');
          });
        });
      }, VIEW_TRANSITION_MS);
      return () => clearTimeout(timer);
    }
  }, [viewMode]);

  // Auto-start tutorial on first book open (wait until content has loaded so DOM targets exist)
  useEffect(() => {
    if (!readerTutorialSeen && !isLoading && book) {
      const timer = setTimeout(() => startReaderTutorial(), 500);
      return () => clearTimeout(timer);
    }
  }, [readerTutorialSeen, isLoading, book, startReaderTutorial]);

  // Initialize vocabulary store on mount and sync from server
  useEffect(() => {
    const vocabStore = useVocabularyStore.getState();
    vocabStore.initialize().then(() => {
      vocabStore.syncFromServer();
    });

    // Push to server every 30 seconds while reading
    const syncInterval = setInterval(() => {
      useVocabularyStore.getState().syncToServer();
    }, 30_000);

    // Flush dirty vocabulary entries to IndexedDB before tab closes
    const handleBeforeUnload = () => {
      useVocabularyStore.getState().persistToDB();
    };
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      clearInterval(syncInterval);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      // Final push on unmount
      useVocabularyStore.getState().syncToServer();
    };
  }, []);

  // Load book data (downloads content from cloud if not cached locally)
  useEffect(() => {
    warmupServer();
    async function loadBook() {
      setIsLoading(true);
      try {
        const [bookData, localContent, cachedTranslations] = await Promise.all([
          storageService.getBook(bookId),
          storageService.getBookContent(bookId),
          storageService.getAllTranslationsForBook(bookId)
        ]);

        // Download content from cloud if not cached locally
        let contentData = localContent;
        if (bookData && !contentData && bookData.hash) {
          const cloudContent = await downloadBookContentFromStorage(bookData.hash);
          if (cloudContent) {
            const typed = cloudContent as BookContent;
            typed.bookId = bookId;
            await storageService.saveBookContent(typed);
            contentData = typed;
          }
        }

        if (bookData && contentData) {
          setBook(bookData);
          setContent(contentData);
          setTranslations(cachedTranslations);

          // Calculate pages
          const calculatedPages = calculatePages(contentData.paragraphs);
          setPages(calculatedPages);
          pagesLengthRef.current = calculatedPages.length;

          // Restore last page or start at 0
          const lastPage = bookData.lastPage ?? 0;
          const validPage = Math.min(lastPage, calculatedPages.length - 1);
          const startPage = Math.max(0, validPage);
          setCurrentPage(startPage);
          currentPageRef.current = startPage;

          // Recalculate accurate progress now that we have real page count
          const accurateProgress = calculatedPages.length > 1
            ? Math.min(startPage / (calculatedPages.length - 1), 1)
            : 0;
          if (Math.abs((bookData.progress ?? 0) - accurateProgress) > 0.01) {
            storageService.updateLastPage(bookId, startPage, accurateProgress);
            useLibraryStore.getState().updateBook(bookId, { progress: accurateProgress });
          }

          // Show skip-to-content banner when viewing front matter pages
          if (bookData.contentStartIndex && bookData.contentStartIndex > 0) {
            const contentPage = calculatedPages.findIndex(
              p => p.endParagraphIdx > bookData.contentStartIndex!
            );
            if (contentPage > 0) {
              setContentStartPage(contentPage);
              if (validPage < contentPage) {
                setShowSkipBanner(true);
              }
            }
          }

          // translationHidden is persisted globally via localStorage (not per-book)

          // Initialize translation states based on cached translations
          const states = new Map<number, PageTranslationState>();
          for (let i = 0; i < calculatedPages.length; i++) {
            const range = getParagraphsForPage(calculatedPages, i);
            if (range) {
              // Check translation status for this page
              let allTranslated = true;
              let allAligned = true;
              let hasAnyTranslation = false;
              let hasGaps = false;

              for (let j = range.start; j < range.end; j++) {
                const translation = cachedTranslations.get(j);
                if (!translation) {
                  allTranslated = false;
                  allAligned = false;
                } else {
                  hasAnyTranslation = true;
                  if (hasTranslationGaps(translation)) {
                    hasGaps = true;
                    allTranslated = false;
                  }
                  // Check if aligned (any sentence has alignments)
                  const hasAlignments = translation.sentences.some(s => s.t4tAlignments !== null);
                  if (!hasAlignments) {
                    allAligned = false;
                  }
                }
              }

              // Determine state
              if (allTranslated && !hasGaps && allAligned) {
                states.set(i, 'complete');
              } else if (allTranslated && !hasGaps) {
                states.set(i, 'translated');
              } else if (hasAnyTranslation && hasGaps) {
                states.set(i, 'partial');
              } else {
                states.set(i, 'untranslated');
              }
            }
          }
          setPageTranslationStates(states);

          // Load TOC and build mapping for sidebar navigation
          const bookToc = (contentData.toc as TOCItem[]) || [];
          setToc(bookToc);
          if (bookToc.length > 0) {
            const mapping = buildTocMapping(bookToc, contentData.paragraphs, calculatedPages);
            setTocMapping(mapping);
          }

          // Download translations from Storage for cross-device sync (background)
          setSyncActivity({ phase: 'downloading' });
          downloadTranslationsFromStorage(bookId).then(serverTranslations => {
            if (!serverTranslations || Object.keys(serverTranslations).length === 0) return;

            let hasNew = false;
            const updates = new Map<number, ParagraphTranslation>();

            for (const [key, value] of Object.entries(serverTranslations)) {
              const idx = parseInt(key, 10);
              if (!cachedTranslations.has(idx)) {
                hasNew = true;
                const translation = reconstituteMaps(value as ParagraphTranslation);
                updates.set(idx, translation);
                storageService.saveTranslation(bookId, idx, translation);
              }
            }

            if (hasNew) {
              setTranslations(prev => {
                const next = new Map(prev);
                for (const [idx, trans] of updates) {
                  next.set(idx, trans);
                }
                return next;
              });
            }
          }).catch(err => console.error('Failed to download translations from storage:', err))
            .finally(() => setSyncActivity(null));
        }
      } catch (error) {
        console.error('Failed to load book:', error);
      } finally {
        setIsLoading(false);
      }
    }

    loadBook();
  }, [bookId]);


  // Translate a specific page using two-phase approach:
  // Phase 1: Fast translation (no alignment) - shows text immediately
  // Phase 2: Add alignments - enables word hover features
  const translatePageContent = useCallback(async (pageIndex: number, forceRetranslate: boolean = false, isRetry: boolean = false) => {
    if (!content || !book || !pages[pageIndex]) return;

    // Skip if currently translating
    if (translatingPagesRef.current.has(pageIndex)) return;

    const currentState = pageTranslationStates.get(pageIndex);

    // Skip if fully done (unless forced)
    if (!forceRetranslate && (currentState === 'complete' || currentState === 'translated')) return;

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

    // Clear any previous warning and mark as translating
    setTranslationWarning(null);
    translatingPagesRef.current.add(pageIndex);
    setPageTranslationStates(prev => new Map(prev).set(pageIndex, 'translating'));
    setTranslationActivity({ pageIndex, phase: 'translating' });

    try {
      // Get paragraphs for this page
      let pageParagraphs = content.paragraphs
        .slice(range.start, range.end)
        .map(p => ({ index: p.index, text: p.originalText }));

      // Smart skipping: Filter out paragraphs that are already fully translated
      // This prevents re-translating content that already exists
      // Skip this filter when forceRetranslate is true (stale closure may still see old translations)
      if (!forceRetranslate) {
        pageParagraphs = pageParagraphs.filter(p => {
          const existing = translations.get(p.index);
          if (!existing) return true; // No translation - include
          if (hasTranslationGaps(existing)) return true; // Has gaps - include
          return false; // Already complete - skip
        });
      }

      // If nothing to translate, mark page complete and return early
      if (pageParagraphs.length === 0) {
        console.log(`Page ${pageIndex + 1}: All paragraphs already translated, skipping`);
        // Check if all paragraphs have alignments to determine final state
        let allAligned = true;
        for (let i = range.start; i < range.end; i++) {
          const trans = translations.get(i);
          if (trans && !trans.sentences.some(s => s.t4tAlignments !== null)) {
            allAligned = false;
            break;
          }
        }
        setPageTranslationStates(prev => new Map(prev).set(pageIndex, allAligned ? 'complete' : 'translated'));
        translatingPagesRef.current.delete(pageIndex);
        return;
      }

      // PHASE 1: Fast translation (no alignment)
      const { translations: fastResults, warnings: translationWarnings } = await translatePageFast(
        pageParagraphs,
        book.sourceLanguage,
        book.targetLanguage,
        undefined,
        { bookTitle: book.title, pageNumber: pageIndex }
      );

      if (translationWarnings.length > 0) {
        setTranslationWarning(`Some sentences couldn't be translated. Try retranslating later.`);
      }

      // Update translations state immediately (shows text to user)
      setTranslations(prev => {
        const next = new Map(prev);
        for (const [index, translation] of fastResults) {
          next.set(index, translation);
        }
        return next;
      });

      // Cache fast results (without alignment)
      for (const [index, translation] of fastResults) {
        await storageService.saveTranslation(bookId, index, translation);
        unsyncedTranslationsRef.current.add(index);
      }

      // Mark as translated (text visible, no alignment yet)
      setPageTranslationStates(prev => new Map(prev).set(pageIndex, 'translated'));
      trackEvent('page_translated', { bookId, language: book.sourceLanguage, pageIndex });

      // Yield to browser to allow React to render the translation before starting alignment
      // This ensures the user sees the text immediately, not after alignment completes
      await new Promise(resolve => setTimeout(resolve, 0));

      // PHASE 2: Add alignments
      setPageTranslationStates(prev => new Map(prev).set(pageIndex, 'aligning'));
      setTranslationActivity({ pageIndex, phase: 'aligning' });

      const { translations: alignedResults, warnings: alignmentWarnings } = await alignTranslations(
        fastResults,
        book.sourceLanguage,
        book.targetLanguage,
        undefined,
        { bookTitle: book.title, pageNumber: pageIndex }
      );

      if (alignmentWarnings.length > 0 && translationWarnings.length === 0) {
        setTranslationWarning(`Some word alignments couldn't be completed. Hover highlighting may be incomplete.`);
      }

      // Update with aligned results
      setTranslations(prev => {
        const next = new Map(prev);
        for (const [index, translation] of alignedResults) {
          next.set(index, translation);
        }
        return next;
      });

      // Cache aligned results
      for (const [index, translation] of alignedResults) {
        await storageService.saveTranslation(bookId, index, translation);
        unsyncedTranslationsRef.current.add(index);
      }

      // Check if ALL paragraphs on the page are now complete (including previously translated ones)
      // This handles the case where we only translated some paragraphs
      let allComplete = true;
      for (let i = range.start; i < range.end; i++) {
        // Check the updated translations map
        const trans = alignedResults.get(i) || translations.get(i);
        if (!trans || hasTranslationGaps(trans) || !trans.sentences.some(s => s.t4tAlignments !== null)) {
          allComplete = false;
          break;
        }
      }

      // Mark as complete if all paragraphs are done
      setPageTranslationStates(prev => new Map(prev).set(pageIndex, allComplete ? 'complete' : 'translated'));

    } catch (error) {
      // Check for quota exceeded (403 from proxy)
      if (error instanceof Error && error.message.includes('Monthly translation limit reached')) {
        setQuotaExceeded(true);
        setPageTranslationStates(prev => new Map(prev).set(pageIndex, 'untranslated'));
        return;
      }
      console.error(`Failed to translate page ${pageIndex + 1}:`, error);
      // Revert to previous stable state, then auto-retry once
      const prevState = pageTranslationStates.get(pageIndex);
      if (prevState === 'aligning') {
        setPageTranslationStates(prev => new Map(prev).set(pageIndex, 'translated'));
      } else {
        setPageTranslationStates(prev => new Map(prev).set(pageIndex, 'untranslated'));
      }

      // Auto-retry once on network errors only (server handles LLM retries)
      if (!isRetry && error instanceof TypeError && error.message.includes('fetch')) {
        console.log(`Network error, retrying translation for page ${pageIndex + 1}...`);
        translatingPagesRef.current.delete(pageIndex);
        setTranslationActivity(prev => prev?.pageIndex === pageIndex ? null : prev);
        await new Promise(r => setTimeout(r, 1500));
        translatePageContent(pageIndex, forceRetranslate, true);
        return;
      }
    } finally {
      translatingPagesRef.current.delete(pageIndex);
      setTranslationActivity(prev => prev?.pageIndex === pageIndex ? null : prev);
    }
  }, [content, book, pages, bookId, pageTranslationStates, translations]);

  // NO automatic translation on page change - user must request it
  // This effect is intentionally removed to give users control over translation

  // Shared page save logic — debounced save to IndexedDB + server sync
  const savePageProgress = useCallback((newPage: number) => {
    if (contentStartPage > 0) {
      setShowSkipBanner(newPage < contentStartPage);
    }
    if (savePageTimerRef.current) {
      clearTimeout(savePageTimerRef.current);
    }
    savePageTimerRef.current = setTimeout(() => {
      const progress = pages.length > 1 ? newPage / (pages.length - 1) : 0;
      storageService.updateLastPage(bookId, newPage, progress);
      useLibraryStore.getState().updateBook(bookId, { progress, lastPage: newPage });
      updateReadingProgress(bookId, newPage).catch(err =>
        console.error('Failed to sync reading progress:', err)
      );
    }, SAVE_PAGE_DEBOUNCE);
  }, [pages.length, bookId, contentStartPage]);

  // Handle page change
  const handlePageChange = useCallback((newPage: number) => {
    if (newPage < 0 || newPage >= pages.length) return;

    setCurrentPage(newPage);
    currentPageRef.current = newPage;
    savePageProgress(newPage);
    useDefinitionStore.getState().clearLookedUpWords();
  }, [pages.length, savePageProgress]);

  const toggleSidebar = useCallback(() => {
    setIsSidebarOpen(prev => !prev);
  }, []);

  const closeSidebar = useCallback(() => setIsSidebarOpen(false), []);

  // Keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignore keyboard shortcuts when typing in input fields
      const target = e.target as HTMLElement;
      const isInputFocused = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable;

      // Navigation keys (work even in inputs, with preventDefault)
      if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        if (isInputFocused) return;
        e.preventDefault();
        handlePageChange(currentPage + 1);
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        if (isInputFocused) return;
        e.preventDefault();
        handlePageChange(currentPage - 1);
      } else if (e.key === 'Home') {
        if (isInputFocused) return;
        e.preventDefault();
        handlePageChange(0);
      } else if (e.key === 'End') {
        if (isInputFocused) return;
        e.preventDefault();
        handlePageChange(pages.length - 1);
      }

      // Skip letter shortcuts when typing in inputs
      if (isInputFocused) return;

      // Translation hide toggle (for self-testing)
      if (e.key === 't' || e.key === 'T') {
        const now = Date.now();
        const durationMs = now - translationHiddenStartRef.current;
        translationHiddenStartRef.current = now;
        trackEvent('translation_visibility_changed', {
          bookId,
          isHidden: !translationHidden,
          durationInPreviousStateMs: durationMs,
        });
        toggleTranslationHidden();
      }

      // View mode toggle
      if (e.key === 'v' || e.key === 'V') {
        setViewMode(viewMode === 'side-by-side' ? 'interlinear' : 'side-by-side');
      }

      // Fullscreen toggle
      if (e.key === 'f' || e.key === 'F') {
        toggleFullscreen();
      }

      // Sidebar toggle
      if (e.key === 'm' || e.key === 'M') {
        setIsSidebarOpen(prev => !prev);
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [currentPage, pages.length, handlePageChange, toggleTranslationHidden, translationHidden, viewMode, setViewMode, toggleFullscreen, bookId]);

  // Analytics: track reading session on mount/unmount
  useEffect(() => {
    sessionStartRef.current = Date.now();
    trackEvent('reading_session_started', { bookId });

    return () => {
      const durationMs = Date.now() - sessionStartRef.current;
      trackEvent('reading_session_ended', {
        bookId,
        durationMs,
        pagesRead: pagesViewedInSessionRef.current.size,
      });
    };
  }, [bookId]);

  // Flush pending saves and sync translations on unmount
  useEffect(() => {
    return () => {
      // Flush debounced page save if pending
      if (savePageTimerRef.current) {
        clearTimeout(savePageTimerRef.current);
        const page = currentPageRef.current;
        const total = pagesLengthRef.current;
        const progress = total > 1 ? Math.min(page / (total - 1), 1) : 0;
        storageService.updateLastPage(bookId, page, progress);
        useLibraryStore.getState().updateBook(bookId, { progress, lastPage: page });
        updateReadingProgress(bookId, page).catch(err =>
          console.error('Failed to sync reading progress on close:', err)
        );
      }

      // Sync unsynced translations to Storage on close
      const unsynced = unsyncedTranslationsRef.current;
      if (unsynced.size > 0 && bookId) {
        const syncTranslations = async () => {
          const toSync: Record<number, unknown> = {};
          for (const idx of unsynced) {
            const trans = await storageService.getTranslation(bookId, idx);
            if (trans) toSync[idx] = trans;
          }
          if (Object.keys(toSync).length > 0) {
            await syncTranslationsToStorage(bookId, toSync);
          }
        };
        syncTranslations().catch(err =>
          console.error('Failed to sync translations on close:', err)
        );
      }
    };
  }, [bookId]);

  // Listen for background translations saved by the library page after import
  useEffect(() => {
    const handler = async (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail?.bookId !== bookId) return;

      // Reload all translations from IndexedDB and merge new ones
      const fresh = await storageService.getAllTranslationsForBook(bookId);
      setTranslations(prev => {
        const next = new Map(prev);
        let hasNew = false;
        for (const [idx, trans] of fresh) {
          if (!prev.has(idx)) {
            next.set(idx, trans);
            hasNew = true;
          }
        }
        return hasNew ? next : prev;
      });

      // Update page translation states for any newly translated pages
      if (pages.length > 0) {
        setPageTranslationStates(prev => {
          const next = new Map(prev);
          for (let i = 0; i < pages.length; i++) {
            const range = getParagraphsForPage(pages, i);
            if (!range) continue;
            const currentState = prev.get(i);
            if (currentState === 'complete') continue; // already done

            let allTranslated = true;
            let allAligned = true;
            let hasAny = false;
            let hasGaps = false;
            for (let j = range.start; j < range.end; j++) {
              const t = fresh.get(j);
              if (!t) { allTranslated = false; allAligned = false; }
              else {
                hasAny = true;
                if (hasTranslationGaps(t)) { hasGaps = true; allTranslated = false; }
                if (!t.sentences.some(s => s.t4tAlignments !== null)) allAligned = false;
              }
            }

            let state: PageTranslationState;
            if (allTranslated && !hasGaps && allAligned) state = 'complete';
            else if (allTranslated && !hasGaps) state = 'translated';
            else if (hasAny && hasGaps) state = 'partial';
            else state = 'untranslated';
            next.set(i, state);
          }
          return next;
        });
      }
    };

    window.addEventListener('background-translations-saved', handler);
    return () => window.removeEventListener('background-translations-saved', handler);
  }, [bookId, pages]);

  // Save translation hidden state when it changes
  useEffect(() => {
    if (book) {
      storageService.updateTranslationHidden(bookId, translationHidden);
    }
  }, [bookId, book, translationHidden]);

  // Retranslate handler - clears current page's cache and re-translates it
  const handleRetranslate = useCallback(async () => {
    if (!content || !book) return;
    // Block if a translation is already in progress
    if (translatingPagesRef.current.size > 0) return;

    trackEvent('page_retranslated', { bookId, pageIndex: currentPage });

    const range = getParagraphsForPage(pages, currentPage);
    if (!range) return;

    // Clear only the current page's translations
    for (let j = range.start; j < range.end; j++) {
      await storageService.deleteTranslation(bookId, j);
    }
    setTranslations(prev => {
      const next = new Map(prev);
      for (let j = range.start; j < range.end; j++) {
        next.delete(j);
      }
      return next;
    });

    // Reset only the current page's state
    setPageTranslationStates(prev => new Map(prev).set(currentPage, 'untranslated'));

    // Translate current page immediately
    translatePageContent(currentPage, true);
  }, [content, book, bookId, pages, currentPage, translatePageContent]);

  // Batch translate a range of pages
  const handleTranslateRange = useCallback(async (startPage: number, endPage: number) => {
    if (!content || !book) return;

    // Collect pages that need translation
    const pagesToTranslate: number[] = [];
    for (let i = startPage; i <= endPage; i++) {
      const state = pageTranslationStates.get(i);
      // Include untranslated, partial, and translated-but-not-aligned pages
      if (state === 'untranslated' || state === 'partial' || state === 'translated') {
        pagesToTranslate.push(i);
      }
    }

    if (pagesToTranslate.length === 0) return;

    trackEvent('batch_translation_started', {
      bookId,
      requestedPages: endPage - startPage + 1,
      pagesToTranslate: pagesToTranslate.length,
    });

    // Block if a translation is already in progress
    if (translatingPagesRef.current.size > 0) return;

    // Translate pages sequentially. First page runs at full speed;
    // subsequent pages are paced to avoid hitting Groq's 250K tokens/minute
    // limit on gpt-oss-120b (~38K tokens/page for idiom detection/verification).
    // Alignment moved to Hetzner (no longer uses Groq TPM).
    const TPM_PACING_DELAY_MS = 3_500;

    for (let i = 0; i < pagesToTranslate.length; i++) {
      // Check if still mounted
      if (!content || !book) break;

      // Pace after the first page
      if (i > 0) {
        await new Promise(r => setTimeout(r, TPM_PACING_DELAY_MS));
      }

      const pageIdx = pagesToTranslate[i];
      await translatePageContent(pageIdx, pageTranslationStates.get(pageIdx) === 'partial');
    }
  }, [content, book, pageTranslationStates, translatePageContent]);


  // Translate current page + next N pages
  const handleTranslateNext = useCallback((numPages: number = PAGES_PER_BATCH) => {
    if (!content || !book) return;

    const endPage = Math.min(currentPage + numPages - 1, pages.length - 1);
    handleTranslateRange(currentPage, endPage);
  }, [content, book, currentPage, pages.length, handleTranslateRange]);

  // Sync page translation state with actual translations when navigating
  // This handles the case where a page was translated in a batch but user navigated before state was synced
  useEffect(() => {
    const state = pageTranslationStates.get(currentPage);

    // Skip if already in a good state
    if (state === 'translating' || state === 'aligning' || state === 'translated' || state === 'complete') {
      return;
    }

    // Check if we have actual translations in the map
    const range = getParagraphsForPage(pages, currentPage);
    if (!range) return;

    let hasAllTranslations = true;
    let allAligned = true;
    let hasGaps = false;

    for (let i = range.start; i < range.end; i++) {
      const trans = translations.get(i);
      if (!trans || !trans.sentences || trans.sentences.length === 0) {
        hasAllTranslations = false;
        break;
      }
      if (hasTranslationGaps(trans)) {
        hasGaps = true;
        hasAllTranslations = false;
        break;
      }
      if (!trans.sentences.some(s => s.t4tAlignments !== null)) {
        allAligned = false;
      }
    }

    // If translations exist but state is stale, sync it
    if (hasAllTranslations) {
      const newState: PageTranslationState = allAligned ? 'complete' : 'translated';
      setPageTranslationStates(prev => new Map(prev).set(currentPage, newState));
    } else if (hasGaps && state !== 'partial') {
      setPageTranslationStates(prev => new Map(prev).set(currentPage, 'partial'));
    }
  }, [currentPage, pages, translations, pageTranslationStates]);

  // Track page views for analytics (fires on page change including initial load)
  const prevTrackedPageRef = useRef<number>(-1);
  useEffect(() => {
    if (!book || pages.length === 0 || isLoading) return;
    if (currentPage === prevTrackedPageRef.current) return;
    prevTrackedPageRef.current = currentPage;

    const state = pageTranslationStates.get(currentPage);
    const hasTranslation = state === 'translated' || state === 'aligning' || state === 'complete';
    pagesViewedInSessionRef.current.add(currentPage);
    trackEvent('page_viewed', {
      bookId,
      language: book.sourceLanguage,
      pageIndex: currentPage,
      hasTranslation,
    });

    // Record vocabulary encounters for source tokens on this page
    if (hasTranslation) {
      const range = getParagraphsForPage(pages, currentPage);
      if (range) {
        const allTokens: string[] = [];
        for (let i = range.start; i < range.end; i++) {
          const trans = translations.get(i);
          if (trans?.sentences) {
            for (const sentence of trans.sentences) {
              allTokens.push(...sentence.srcTokens);
            }
            // Record expression encounters from alignment data
            for (const sentence of trans.sentences) {
              if (sentence.t4tAlignments) {
                const seenGroupIds = new Set<number>();
                for (const group of sentence.t4tAlignments) {
                  if (group?.isIdiom && !seenGroupIds.has(group.groupId)) {
                    seenGroupIds.add(group.groupId);
                    const expressionText = group.sourceWords
                      .map(idx => sentence.srcTokens[idx])
                      .join(' ');
                    useVocabularyStore.getState().recordExpressionEncounter(
                      expressionText, book.sourceLanguage, bookId
                    );
                  }
                }
              }
            }
          }
        }
        if (allTokens.length > 0) {
          useVocabularyStore.getState().recordPageEncounters(
            allTokens, book.sourceLanguage, bookId, currentPage
          );
        }
      }
    }
  }, [currentPage, book, bookId, pages.length, isLoading, pageTranslationStates, pages, translations]);

  // Check if current page needs translation
  const currentPageNeedsTranslation = useMemo(() => {
    const state = pageTranslationStates.get(currentPage);

    // If we're translating, aligning, translated, or complete, don't show prompt
    if (state === 'translating' || state === 'aligning' || state === 'translated' || state === 'complete') {
      return false;
    }

    // Also check translations map directly (in case state hasn't synced yet)
    const range = getParagraphsForPage(pages, currentPage);
    if (range) {
      let hasAllTranslations = true;
      for (let i = range.start; i < range.end; i++) {
        const trans = translations.get(i);
        if (!trans || !trans.sentences || trans.sentences.length === 0 || hasTranslationGaps(trans)) {
          hasAllTranslations = false;
          break;
        }
      }
      if (hasAllTranslations) {
        return false;
      }
    }

    return state === 'untranslated' || state === 'partial' || !state;
  }, [currentPage, pageTranslationStates, pages, translations]);

  // Vocabulary coverage for the current page
  const pageCoverage = useMemo(() => {
    if (!book || pages.length === 0) return null;
    const range = getParagraphsForPage(pages, currentPage);
    if (!range) return null;

    const allTokens: string[] = [];
    for (let i = range.start; i < range.end; i++) {
      const trans = translations.get(i);
      if (trans?.sentences) {
        for (const sentence of trans.sentences) {
          allTokens.push(...sentence.srcTokens);
        }
      }
    }
    if (allTokens.length === 0) return null;

    return useVocabularyStore.getState().getPageCoverage(allTokens, book.sourceLanguage);
  }, [currentPage, pages, translations, book]);

  // New words count from vocabulary store
  const newWordsCount = useVocabularyStore(s => s.lookedUpThisSession.size);

  // Get flattened sentences for any page index
  const getSentencesForPage = useCallback((pageIndex: number): FlattenedSentence[] => {
    if (!content || pages.length === 0 || pageIndex < 0 || pageIndex >= pages.length) return [];

    const range = getParagraphsForPage(pages, pageIndex);
    if (!range) return [];

    const result: FlattenedSentence[] = [];
    let globalIdx = 0;

    for (let paraIdx = range.start; paraIdx < range.end; paraIdx++) {
      const paragraph = content.paragraphs[paraIdx];
      if (!paragraph) continue;

      const translation = translations.get(paraIdx);

      if (translation && translation.sentences.length > 0) {
        // Safety net: check if the translated sentences cover enough of the paragraph.
        // When the LLM strips OCR artifacts (inline page/line numbers), some sentences
        // may fail to match back to the paragraph. If we only render matched sentences,
        // the unmatched portions silently disappear. Detect low coverage and fall back
        // to showing the full paragraph text with a placeholder.
        const coveredChars = translation.sentences.reduce(
          (sum, s) => sum + s.original.length, 0
        );
        const paraLength = paragraph.originalText.length;
        const coverageOk = coveredChars >= paraLength * 0.5 || paraLength < 50;

        if (coverageOk) {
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
          // Low coverage — show full paragraph text to prevent text loss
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
  }, [content, pages, translations]);

  const currentPageSentences = useMemo(
    () => getSentencesForPage(currentPage),
    [getSentencesForPage, currentPage]
  );


  // Check if current page is in a loading state
  // Only 'translating' shows loading - during 'aligning' we already have text to show
  const currentPageState = pageTranslationStates.get(currentPage);
  const isCurrentPageLoading = currentPageState === 'translating';
  const isAnyTranslationActive = translationActivity !== null;

  // Find the last fully translated page (for end-of-content prompt)
  // A page is "translated" if it has 'translated', 'aligning', or 'complete' state
  const lastTranslatedPage = useMemo(() => {
    for (let i = pages.length - 1; i >= 0; i--) {
      const state = pageTranslationStates.get(i);
      if (state === 'translated' || state === 'aligning' || state === 'complete') {
        return i;
      }
    }
    return -1;
  }, [pages.length, pageTranslationStates]);

  const translateAheadCount = useMemo(() => {
    return Math.min(PAGES_PER_BATCH, pages.length - currentPage);
  }, [currentPage, pages.length]);

  // Show "translate more" banner when we're at the last translated page
  // and there are more untranslated pages ahead
  const showTranslateMorePrompt = useMemo(() => {
    if (lastTranslatedPage < 0) return false;
    if (lastTranslatedPage >= pages.length - 1) return false; // All pages translated
    // Show when at or past the last translated page
    return currentPage >= lastTranslatedPage;
  }, [currentPage, lastTranslatedPage, pages.length]);

  // Handle "translate more" click - translates next batch
  const handleTranslateMore = useCallback(() => {
    // Start from current page or first untranslated page
    const startPage = Math.max(currentPage, lastTranslatedPage + 1);
    const endPage = Math.min(startPage + PAGES_PER_BATCH - 1, pages.length - 1);
    handleTranslateRange(startPage, endPage);
  }, [currentPage, lastTranslatedPage, pages.length, handleTranslateRange]);

  const handleSkipToContent = useCallback(() => {
    handlePageChange(contentStartPage);
  }, [contentStartPage, handlePageChange]);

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
    <div
      className="h-screen relative bg-base-100"
      style={{
        opacity: mounted ? 1 : 0,
        transition: mounted ? 'opacity 200ms ease-out' : 'none',
      }}
    >
      {/* Reader tutorial overlay */}
      <ReaderTutorial />

      {/* TOC Sidebar */}
      <SidebarMenu
        book={book}
        toc={toc}
        tocMapping={tocMapping}
        currentPage={currentPage}
        isOpen={isSidebarOpen}
        onClose={closeSidebar}
        onNavigate={handlePageChange}
      />

      {/* Auto-hiding top toolbar */}
      <ReaderHeader
        title={book.title}
        onRetranslate={handleRetranslate}
        isTranslating={isAnyTranslationActive}
        onOpenTranslateModal={() => setIsTranslationModalOpen(true)}
        visible={effectiveTopVisible}
        barProps={topBarProps}
        isFullscreen={isFullscreen}
        onToggleFullscreen={toggleFullscreen}
        onToggleSidebar={toggleSidebar}
      />

      {/* Skip to content pill - top center */}
      {showSkipBanner && (
        <div
          className={`fixed left-1/2 z-30 transition-all duration-300 ease-in-out
            ${effectiveTopVisible ? 'top-14' : 'top-3'}`}
          style={{ animation: 'pillIn 0.3s ease-out forwards' }}
        >
          <div className="flex items-center gap-3 px-5 py-2.5 rounded-full bg-base-300/88 backdrop-blur-lg border border-base-content/8 shadow-lg">
            <span className="text-sm text-base-content/75 whitespace-nowrap">
              You might be looking at the preface. First chapter starts on page {contentStartPage + 1}
            </span>
            <button
              className="px-4 py-1.5 rounded-full bg-accent text-accent-content text-xs font-medium whitespace-nowrap hover:brightness-110 transition-all"
              onClick={handleSkipToContent}
            >
              Skip to content
            </button>
          </div>
        </div>
      )}

      {/* Quota exceeded banner - stays as full-width bar (different category: error/warning) */}
      {quotaExceeded && (
        <div
          className={`fixed left-0 right-0 z-30 transition-all duration-300 ease-in-out
            ${effectiveTopVisible ? 'top-11' : 'top-0'}`}
        >
          <div className="px-6 py-3 bg-warning/10 border-b border-warning/20 backdrop-blur-sm">
            <span className="text-sm font-medium text-warning-content">Monthly translation limit reached</span>
            <p className="text-xs text-base-content/60 mt-0.5">
              You&apos;ve used all your page translations for this month. Your quota resets at the start of next month.
            </p>
          </div>
        </div>
      )}

      {/* Translation warning banner - dismissible */}
      {translationWarning && (
        <div
          className={`fixed left-0 right-0 z-30 transition-all duration-300 ease-in-out
            ${effectiveTopVisible ? 'top-11' : 'top-0'}
            ${quotaExceeded ? 'mt-[52px]' : ''}`}
        >
          <div className="px-6 py-3 bg-info/10 border-b border-info/20 backdrop-blur-sm flex items-center justify-between">
            <div>
              <span className="text-sm font-medium text-info-content">{translationWarning}</span>
            </div>
            <button
              onClick={() => setTranslationWarning(null)}
              className="text-info-content/60 hover:text-info-content ml-4 text-lg leading-none"
              aria-label="Dismiss"
            >
              &times;
            </button>
          </div>
        </div>
      )}

      {/* Translate now pill - bottom center (more prominent CTA) */}
      {currentPageNeedsTranslation && !isCurrentPageLoading && !translationActivity && (
        <div
          data-tutorial="translate-prompt"
          className={`fixed left-1/2 z-30 transition-all duration-300 ease-in-out
            ${effectiveBottomVisible ? 'bottom-14' : 'bottom-3'}`}
          style={{ animation: 'pillIn 0.3s ease-out forwards' }}
        >
          <div className="flex items-center gap-3 px-5 py-2.5 rounded-full bg-base-300/88 backdrop-blur-lg border border-base-content/8 shadow-lg">
            <span className="text-sm text-base-content/75 whitespace-nowrap">
              This page hasn&apos;t been translated yet
            </span>
            <button
              className="px-5 py-2 rounded-full bg-primary text-primary-content text-xs font-semibold whitespace-nowrap shadow-md shadow-primary/25 hover:brightness-110 transition-all"
              onClick={() => handleTranslateNext(PAGES_PER_BATCH)}
            >
              {translateAheadCount <= 1
                ? 'Translate this page'
                : `Translate ahead (${translateAheadCount} pages)`}
            </button>
          </div>
        </div>
      )}

      {/* Main content area - fills entire screen, padded to clear auto-hide toolbars */}
      <main data-tutorial="text-content" className="absolute inset-0 pl-8 pr-0 pt-14 pb-14 overflow-y-auto overflow-x-hidden">
        <div className={`${renderedViewMode === 'interlinear' ? 'max-w-3xl' : 'max-w-6xl'} mx-auto pr-8 transition-[max-width] duration-300 ease-in-out`}>
          <div
            style={{
              clipPath: viewClipPath,
              transition: 'clip-path 300ms ease-in-out',
            }}
          >
            {renderedViewMode === 'interlinear' ? (
              <InterlinearView
                key={currentPage}
                sentences={currentPageSentences}
                isLoading={isCurrentPageLoading}
                sourceLang={book.sourceLanguage}
              />
            ) : (
              <PageView
                key={currentPage}
                sentences={currentPageSentences}
                isLoading={isCurrentPageLoading}
                sourceLang={book.sourceLanguage}
              />
            )}
          </div>
        </div>
      </main>

      {/* Translate ahead pill - bottom center (standard CTA) */}
      {showTranslateMorePrompt && !currentPageNeedsTranslation && !isAnyTranslationActive && (
        <div
          className={`fixed left-1/2 z-30 transition-all duration-300 ease-in-out
            ${effectiveBottomVisible ? 'bottom-14' : 'bottom-3'}`}
          style={{ animation: 'pillIn 0.3s ease-out forwards' }}
        >
          <div className="flex items-center gap-3 px-5 py-2.5 rounded-full bg-base-300/88 backdrop-blur-lg border border-base-content/8 shadow-lg">
            <span className="text-sm text-base-content/75 whitespace-nowrap">
              You&apos;ve reached the end of translated content
            </span>
            <button
              className="px-4 py-1.5 rounded-full bg-primary text-primary-content text-xs font-medium whitespace-nowrap hover:brightness-110 transition-all"
              onClick={handleTranslateMore}
            >
              Translate ahead ({Math.min(PAGES_PER_BATCH, pages.length - 1 - lastTranslatedPage)} pages)
            </button>
          </div>
        </div>
      )}

      {/* Floating translation progress badge */}
      <TranslationProgress activity={translationActivity} syncActivity={syncActivity} backgroundStatus={bgStatus} />

      {/* Auto-hiding bottom navigation */}
      <PageNavigation
        currentPage={currentPage}
        pageCount={pages.length}
        onPageChange={handlePageChange}
        disabled={false}
        visible={effectiveBottomVisible}
        barProps={bottomBarProps}
        coverage={pageCoverage}
        newWordsCount={newWordsCount}
        onNewWordsClick={() => setIsWordSummaryOpen(true)}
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

      {/* Definition panel */}
      <DefinitionPanel />

      {/* Word summary panel */}
      <WordSummaryPanel
        isOpen={isWordSummaryOpen}
        onClose={() => setIsWordSummaryOpen(false)}
      />
    </div>
  );
}
