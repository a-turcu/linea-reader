'use client';

import { useEffect, useCallback, useState, useMemo, useRef } from 'react';

import type { Book, BookContent, Paragraph, TOCItem } from '@/types/book';
import type { ParagraphTranslation, FlattenedSentence } from '@/types/translation';
import { useReaderStore } from '@/store/readerStore';
import { useLibraryStore } from '@/store/libraryStore';
import { translatePageFast, alignOnly, detectIdiomsForPage, warmupServer } from '@/services/translationService';
import { batchLemmatize } from '@/services/definitionService';
import { storageService, reconstituteMaps } from '@/lib/db';
import { updateReadingProgress, downloadBookContentFromStorage, downloadTranslationsFromStorage, syncTranslationsToStorage, getUserBook } from '@/lib/db/actions';
import { getTranslationQuota } from '@/lib/db/subscription-actions';
import { calculatePages, getParagraphsForPage, getPreloadPages, type PageBoundary } from '@/lib/pagination';
import { buildTocMapping, type TOCMapping } from '@/lib/tocMapping';
import { trackEvent } from '@/lib/analytics';

import ReaderHeader from './ReaderHeader';
import SidebarMenu from './SidebarMenu';
import PageView from './PageView';
import PageNavigation from './PageNavigation';
import TranslationProgress from './TranslationProgress';
import ReaderTutorial from './ReaderTutorial';
import ScaffoldingToast from './ScaffoldingToast';
import DefinitionPanel from './DefinitionPanel';
import WordSummaryPanel from './WordSummaryPanel';
import { useTranslationQueue, type PageTranslationState } from '../hooks/useTranslationQueue';
import { useAutoHide } from '../hooks/useAutoHide';
import { useFullscreen } from '../hooks/useFullscreen';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { useOnboardingStore } from '@/store/onboardingStore';
import { useDefinitionStore } from '@/store/definitionStore';
import { useVocabularyStore } from '@/store/vocabularyStore';
import { loadFrequencyData } from '@/lib/vocabularyUtils';
import { IDIOM_DETECTION_ENABLED } from '@/lib/featureFlags';

interface ReaderProps {
  bookId: string;
}

// Debounce delay for saving last page (ms)
const SAVE_PAGE_DEBOUNCE = 1000;

/**
 * Check if a paragraph translation has gaps (empty or missing sentences).
 * A gap is when the translation exists but the translation field is empty/missing.
 */
function hasTranslationGaps(translation: ParagraphTranslation): boolean {
  if (!translation.sentences || translation.sentences.length === 0) {
    return true;
  }
  return translation.sentences.some(s => !s.translation || s.translation.trim() === '');
}

export default function Reader({ bookId }: ReaderProps) {
  const [book, setBook] = useState<Book | null>(null);
  const [content, setContent] = useState<BookContent | null>(null);
  const [translations, setTranslations] = useState<Map<number, ParagraphTranslation>>(new Map());
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<'not_found' | 'content_unavailable' | null>(null);

  // Page state
  const [pages, setPages] = useState<PageBoundary[]>([]);
  const [currentPage, setCurrentPage] = useState(0);
  const [pageTranslationStates, setPageTranslationStates] = useState<Map<number, PageTranslationState>>(new Map());

  // Quota exceeded state
  const [quotaExceeded, setQuotaExceeded] = useState(false);
  const [isDev, setIsDev] = useState(false);

  // Translation warning state (partial results)
  const [translationWarning, setTranslationWarning] = useState<string | null>(null);

  // Sidebar state
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [toc, setToc] = useState<TOCItem[]>([]);
  const [tocMapping, setTocMapping] = useState<Map<number, TOCMapping>>(new Map());

  // Whether initial cloud sync has finished (queue waits for this)
  const [syncComplete, setSyncComplete] = useState(false);

  // Sync activity for download/upload progress indicator
  const [syncActivity, setSyncActivity] = useState<{
    phase: 'downloading' | 'uploading';
    detail?: string;
  } | null>(null);

  // Word summary panel
  const [isWordSummaryOpen, setIsWordSummaryOpen] = useState(false);

  // Scaffolding toast: tracks whether current page has blurred sentences
  const [hasBlurredSentences, setHasBlurredSentences] = useState(false);

  // Debounce timer for saving last page
  const savePageTimerRef = useRef<NodeJS.Timeout | null>(null);
  const currentPageRef = useRef(0);
  const pagesLengthRef = useRef(0);


  // Track paragraph indices translated in this session but not yet synced to Storage
  const unsyncedTranslationsRef = useRef<Set<number>>(new Set());

  // Analytics: session tracking
  const sessionStartRef = useRef<number>(Date.now());
  const pagesViewedInSessionRef = useRef<Set<number>>(new Set());

  // Guard to auto-translate only once on mount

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

  const { readerTutorialRunning } = useOnboardingStore();

  // Force toolbars visible during tutorial so tooltips can point at buttons
  const effectiveTopVisible = topVisible || readerTutorialRunning;
  const effectiveBottomVisible = bottomVisible || readerTutorialRunning;

  // Check dev role on mount
  useEffect(() => {
    getTranslationQuota().then(q => setIsDev(q.isDev)).catch(() => {});
  }, []);

  // Initialize vocabulary store on mount and sync from server
  useEffect(() => {
    // Load frequency data for this book's language (idempotent)
    if (book?.sourceLanguage) {
      loadFrequencyData(book.sourceLanguage);
    }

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

  // Load book data.
  // 1) Server is source of truth for book metadata — fetch via getUserBook.
  // 2) Content is cached in IDB by hash; on miss, download from Supabase Storage.
  // 3) "Not found" means metadata is genuinely missing (deleted / bad URL).
  //    "Content unavailable" means metadata exists but we can't get the text.
  useEffect(() => {
    warmupServer();
    async function loadBook() {
      setIsLoading(true);
      setLoadError(null);
      try {
        const row = await getUserBook(bookId);
        if (!row) {
          setLoadError('not_found');
          return;
        }

        const estimatedPages = Math.max(1, Math.ceil((row.paragraphCount ?? 0) / 12));
        const lastPage = row.lastPage ?? 0;
        const bookData: Book = {
          id: row.bookId,
          title: row.title ?? 'Untitled',
          author: row.author ?? undefined,
          sourceLanguage: row.language ?? 'nl',
          targetLanguage: row.targetLanguage ?? 'en',
          createdAt: row.addedAt?.getTime?.() ?? Date.now(),
          updatedAt: Date.now(),
          paragraphCount: row.paragraphCount ?? 0,
          lastPage,
          progress: estimatedPages > 1 ? Math.min(lastPage / (estimatedPages - 1), 1) : 0,
          format: (row.format as 'epub' | 'txt') ?? 'txt',
          coverImageUrl: row.coverUrl ?? undefined,
          hash: row.hash ?? undefined,
          contentStartIndex: row.contentStartIndex ?? undefined,
        };

        // Cache lookup by hash, falling back to cloud download.
        let contentData: BookContent | undefined;
        if (bookData.hash) {
          contentData = await storageService.getBookContentByHash(bookData.hash);
          if (!contentData) {
            const cloudContent = await downloadBookContentFromStorage(bookData.hash);
            if (cloudContent) {
              const typed = cloudContent as BookContent;
              typed.bookId = bookId;
              await storageService.saveBookContentByHash(bookData.hash, typed);
              contentData = typed;
            }
          } else {
            // Cache hit — rewrite bookId in case the same file was re-imported
            // under a new bookId since the last cache write.
            contentData.bookId = bookId;
          }
        }

        const cachedTranslations = await storageService.getAllTranslationsForBook(bookId);

        if (!contentData) {
          setLoadError('content_unavailable');
          setBook(bookData);
          return;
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
            useLibraryStore.getState().updateBook(bookId, { progress: accurateProgress });
            updateReadingProgress(bookId, startPage).catch(err =>
              console.error('Failed to sync reading progress:', err)
            );
          }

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
                  const hasAlignments = translation.sentences.some(s => s.alignments !== null);
                  if (!hasAlignments) {
                    allAligned = false;
                  }
                }
              }

              // Check if idiom enrichment has been done
              // (always true when idiom detection is disabled for beta)
              let allEnriched = allAligned;
              if (IDIOM_DETECTION_ENABLED && allAligned) {
                for (let j = range.start; j < range.end; j++) {
                  const translation = cachedTranslations.get(j);
                  if (translation && !translation.hasIdioms) {
                    allEnriched = false;
                    break;
                  }
                }
              }

              // Determine state
              if (allTranslated && !hasGaps && allAligned && allEnriched) {
                states.set(i, 'complete');
              } else if (allTranslated && !hasGaps && allAligned) {
                states.set(i, 'wordAligned');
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

          // Download translations from Storage for cross-device sync (background, silent)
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

              // Recompute page states for pages affected by synced translations
              setPageTranslationStates(prev => {
                const next = new Map(prev);
                for (const [idx] of updates) {
                  // Find which page this paragraph belongs to
                  for (let p = 0; p < calculatedPages.length; p++) {
                    const range = getParagraphsForPage(calculatedPages, p);
                    if (range && idx >= range.start && idx < range.end) {
                      // Re-derive state for this page
                      let allTranslated = true;
                      let allAligned = true;
                      let hasGaps = false;
                      let allEnriched = true;
                      for (let j = range.start; j < range.end; j++) {
                        const t = updates.get(j) ?? cachedTranslations.get(j);
                        if (!t) { allTranslated = false; allAligned = false; allEnriched = false; continue; }
                        if (hasTranslationGaps(t)) { hasGaps = true; allTranslated = false; }
                        if (!t.sentences.some(s => s.alignments !== null)) { allAligned = false; allEnriched = false; }
                        if (IDIOM_DETECTION_ENABLED && !t.hasIdioms) allEnriched = false;
                      }
                      if (allTranslated && !hasGaps && allAligned && allEnriched) next.set(p, 'complete');
                      else if (allTranslated && !hasGaps && allAligned) next.set(p, 'wordAligned');
                      else if (allTranslated && !hasGaps) next.set(p, 'translated');
                      break;
                    }
                  }
                }
                return next;
              });
            }
          }).catch(err => console.error('Failed to download translations from storage:', err))
            .finally(() => {
              setSyncActivity(null);
              setSyncComplete(true);
            });
        }
      } catch (error) {
        console.error('Failed to load book:', error);
      } finally {
        setIsLoading(false);
      }
    }

    loadBook();
  }, [bookId]);


  // Refs to avoid stale closures in queue callbacks
  const translationsRef = useRef(translations);
  translationsRef.current = translations;

  // Helper: extract translations for a given page's paragraphs
  const getPageTranslations = useCallback((pageIndex: number): Map<number, ParagraphTranslation> => {
    const range = getParagraphsForPage(pages, pageIndex);
    if (!range) return new Map();
    const pageTranslations = new Map<number, ParagraphTranslation>();
    for (let i = range.start; i < range.end; i++) {
      const t = translationsRef.current.get(i);
      if (t) pageTranslations.set(i, t);
    }
    return pageTranslations;
  }, [pages]);

  // Queue callback: translate a page (fast, no alignment)
  const translatePageForQueue = useCallback(async (pageIndex: number, signal: AbortSignal) => {
    if (!content || !book || !pages[pageIndex]) return;

    const range = getParagraphsForPage(pages, pageIndex);
    if (!range) return;

    // Get paragraphs, filtering out already-translated ones (smart skip)
    let pageParagraphs = content.paragraphs
      .slice(range.start, range.end)
      .map(p => ({ index: p.index, text: p.originalText }));

    pageParagraphs = pageParagraphs.filter(p => {
      const existing = translationsRef.current.get(p.index);
      if (!existing) return true;
      if (hasTranslationGaps(existing)) return true;
      return false;
    });

    if (pageParagraphs.length === 0) return;

    const { translations: fastResults, warnings } = await translatePageFast(
      pageParagraphs,
      book.sourceLanguage,
      book.targetLanguage,
      signal,
      { bookTitle: book.title, pageNumber: pageIndex }
    );

    if (warnings.length > 0) {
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

    // Cache fast results
    for (const [index, translation] of fastResults) {
      await storageService.saveTranslation(bookId, index, translation);
      unsyncedTranslationsRef.current.add(index);
    }

    trackEvent('page_translated', { bookId, language: book.sourceLanguage, pageIndex });
  }, [content, book, pages, bookId]);

  // Queue callback: align a page (word alignments, no idioms)
  const alignPageForQueue = useCallback(async (pageIndex: number, signal: AbortSignal) => {
    if (!content || !book || !pages[pageIndex]) return;

    const pageTranslations = getPageTranslations(pageIndex);
    if (pageTranslations.size === 0) return;

    const { translations: alignedResults, warnings } = await alignOnly(
      pageTranslations,
      book.sourceLanguage,
      book.targetLanguage,
      signal,
      { bookTitle: book.title, pageNumber: pageIndex }
    );

    if (warnings.length > 0) {
      setTranslationWarning(`Some word alignments couldn't be completed. Hover highlighting may be incomplete.`);
    }

    setTranslations(prev => {
      const next = new Map(prev);
      for (const [index, translation] of alignedResults) {
        next.set(index, translation);
      }
      return next;
    });

    for (const [index, translation] of alignedResults) {
      await storageService.saveTranslation(bookId, index, translation);
      unsyncedTranslationsRef.current.add(index);
    }
  }, [content, book, pages, bookId, getPageTranslations]);

  // Queue callback: enrich a page (idiom detection)
  const enrichPageForQueue = useCallback(async (pageIndex: number, signal: AbortSignal) => {
    if (!content || !book || !pages[pageIndex]) return;

    const pageTranslations = getPageTranslations(pageIndex);
    if (pageTranslations.size === 0) return;

    const { translations: enrichedResults } = await detectIdiomsForPage(
      pageTranslations,
      book.sourceLanguage,
      book.targetLanguage,
      signal,
      { bookTitle: book.title, pageNumber: pageIndex }
    );

    setTranslations(prev => {
      const next = new Map(prev);
      for (const [index, translation] of enrichedResults) {
        next.set(index, translation);
      }
      return next;
    });

    for (const [index, translation] of enrichedResults) {
      await storageService.saveTranslation(bookId, index, translation);
      unsyncedTranslationsRef.current.add(index);
    }
  }, [content, book, pages, bookId, getPageTranslations]);

  // Queue state change handler
  const handleQueueStateChange = useCallback((page: number, state: PageTranslationState) => {
    setPageTranslationStates(prev => new Map(prev).set(page, state));
  }, []);

  // Queue error handler
  const handleQueueError = useCallback((page: number, phase: number, error: Error) => {
    console.error(`Translation error on page ${page + 1} phase ${phase}:`, error);
    if (error.message.includes('Monthly translation limit reached')) {
      setQuotaExceeded(true);
    }
  }, []);

  // Translation queue hook — auto-translates current page + lookahead
  const { queueStatus } = useTranslationQueue({
    bookId,
    currentPage,
    totalPages: pages.length,
    enabled: syncComplete,
    getPageState: (page) => pageTranslationStates.get(page) || 'untranslated',
    translatePage: translatePageForQueue,
    alignPage: alignPageForQueue,
    enrichPage: enrichPageForQueue,
    onStateChange: handleQueueStateChange,
    onError: handleQueueError,
    onQuotaExceeded: () => setQuotaExceeded(true),
  });

  // Derive translation activity from queue status for progress display
  const translationActivity = useMemo(() => {
    if (!queueStatus.active) return null;
    const state = pageTranslationStates.get(queueStatus.active.page);
    let phase: 'translating' | 'aligning' | 'enriching' = 'translating';
    if (state === 'aligning') phase = 'aligning';
    if (state === 'enriching') phase = 'enriching';
    return { pageIndex: queueStatus.active.page, phase };
  }, [queueStatus, pageTranslationStates]);

  // Shared page save logic — debounced save to IndexedDB + server sync
  const savePageProgress = useCallback((newPage: number) => {
    if (savePageTimerRef.current) {
      clearTimeout(savePageTimerRef.current);
    }
    savePageTimerRef.current = setTimeout(() => {
      const progress = pages.length > 1 ? newPage / (pages.length - 1) : 0;
      useLibraryStore.getState().updateBook(bookId, { progress, lastPage: newPage });
      updateReadingProgress(bookId, newPage).catch(err =>
        console.error('Failed to sync reading progress:', err)
      );
    }, SAVE_PAGE_DEBOUNCE);
  }, [pages.length, bookId]);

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

      // Sidebar toggle
      if (e.key === 'm' || e.key === 'M') {
        setIsSidebarOpen(prev => !prev);
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [currentPage, pages.length, handlePageChange, toggleFullscreen, bookId]);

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
            let allEnriched = true;
            let hasAny = false;
            let hasGaps = false;
            for (let j = range.start; j < range.end; j++) {
              const t = fresh.get(j);
              if (!t) { allTranslated = false; allAligned = false; allEnriched = false; }
              else {
                hasAny = true;
                if (hasTranslationGaps(t)) { hasGaps = true; allTranslated = false; }
                if (!t.sentences.some(s => s.alignments !== null)) { allAligned = false; allEnriched = false; }
                else if (IDIOM_DETECTION_ENABLED && !t.hasIdioms) { allEnriched = false; }
              }
            }

            let state: PageTranslationState;
            if (allTranslated && !hasGaps && allAligned && allEnriched) state = 'complete';
            else if (allTranslated && !hasGaps && allAligned) state = 'wordAligned';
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

  // Retranslate handler - clears current page's cache and re-translates it
  const handleRetranslate = useCallback(async () => {
    if (!content || !book) return;
    // Block if the queue is actively processing the current page
    if (queueStatus.active?.page === currentPage) return;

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

    // Reset only the current page's state — the queue will pick it up automatically
    setPageTranslationStates(prev => new Map(prev).set(currentPage, 'untranslated'));
  }, [content, book, bookId, pages, currentPage, queueStatus]);

  // Sync page translation state with actual translations when navigating
  // This handles the case where a page was translated in a batch but user navigated before state was synced
  useEffect(() => {
    const state = pageTranslationStates.get(currentPage);

    // Skip if already in an active or terminal state
    if (state === 'translating' || state === 'aligning' || state === 'enriching' ||
        state === 'translated' || state === 'wordAligned' || state === 'complete') {
      return;
    }

    // Check if we have actual translations in the map
    const range = getParagraphsForPage(pages, currentPage);
    if (!range) return;

    let hasAllTranslations = true;
    let allAligned = true;
    let allEnriched = true;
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
      if (!trans.sentences.some(s => s.alignments !== null)) {
        allAligned = false;
        allEnriched = false;
      } else if (IDIOM_DETECTION_ENABLED && !trans.hasIdioms) {
        allEnriched = false;
      }
    }

    // If translations exist but state is stale, sync it
    if (hasAllTranslations) {
      let newState: PageTranslationState;
      if (allAligned && allEnriched) newState = 'complete';
      else if (allAligned) newState = 'wordAligned';
      else newState = 'translated';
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
    const hasTranslation = state === 'translated' || state === 'aligning' || state === 'wordAligned' || state === 'enriching' || state === 'complete';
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
        const alignedTranslations = new Map<string, string>();
        for (let i = range.start; i < range.end; i++) {
          const trans = translations.get(i);
          if (trans?.sentences) {
            for (const sentence of trans.sentences) {
              allTokens.push(...sentence.srcTokens);
              // Extract aligned translations from alignment groups
              if (sentence.alignments && sentence.translationTokens) {
                for (const group of sentence.alignments) {
                  if (!group || group.isIdiom) continue;
                  // Map each source token to its aligned target word(s)
                  const targetText = group.targetWords
                    .map(idx => sentence.translationTokens[idx])
                    .filter(Boolean)
                    .join(' ');
                  if (targetText) {
                    for (const srcIdx of group.sourceWords) {
                      const srcToken = sentence.srcTokens[srcIdx]?.toLowerCase();
                      if (srcToken && !alignedTranslations.has(srcToken)) {
                        alignedTranslations.set(srcToken, targetText);
                      }
                    }
                  }
                }
              }
            }
            // Record expression encounters from alignment data
            for (const sentence of trans.sentences) {
              if (sentence.alignments) {
                const seenGroupIds = new Set<number>();
                for (const group of sentence.alignments) {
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
            allTokens, book.sourceLanguage, bookId, currentPage,
            alignedTranslations.size > 0 ? alignedTranslations : undefined
          );
          // Fire-and-forget: enrich passive encounters with dictionary lemmas
          batchLemmatize(allTokens, book.sourceLanguage).then(lemmaMap => {
            if (Object.keys(lemmaMap).length > 0) {
              useVocabularyStore.getState().applyLemmas(lemmaMap, book.sourceLanguage);
            }
          });
        }
      }
    }
  }, [currentPage, book, bookId, pages.length, isLoading, pageTranslationStates, pages, translations]);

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

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <span className="loading loading-spinner loading-lg"></span>
      </div>
    );
  }

  if (loadError === 'not_found' || (!book && !isLoading)) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4">
        <p className="text-error">Book not found</p>
        <button className="btn btn-sm" onClick={() => window.location.assign('/library')}>
          Back to library
        </button>
      </div>
    );
  }

  if (loadError === 'content_unavailable' || !content) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 px-6 text-center">
        <p className="text-error">Book content unavailable</p>
        <p className="text-sm text-base-content/60 max-w-md">
          The book metadata is there but the text couldn&apos;t be loaded. Try re-importing
          the file, or go back to your library.
        </p>
        <button className="btn btn-sm" onClick={() => window.location.assign('/library')}>
          Back to library
        </button>
      </div>
    );
  }

  if (!book) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <span className="loading loading-spinner loading-lg"></span>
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
        onRetranslate={isDev ? handleRetranslate : undefined}
        isTranslating={isAnyTranslationActive}
        visible={effectiveTopVisible}
        barProps={topBarProps}
        isFullscreen={isFullscreen}
        onToggleFullscreen={toggleFullscreen}
        onToggleSidebar={toggleSidebar}
      />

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

      {/* Main content area - fills entire screen, padded to clear auto-hide toolbars */}
      <main data-tutorial="text-content" className="absolute inset-0 pl-8 pr-0 pt-14 pb-14 overflow-y-auto overflow-x-hidden">
        <div className="max-w-6xl mx-auto pr-8">
          <PageView
            key={currentPage}
            sentences={currentPageSentences}
            isLoading={isCurrentPageLoading}
            sourceLang={book.sourceLanguage}
            onHasBlurredSentences={setHasBlurredSentences}
          />
        </div>
      </main>

      {/* Scaffolding toast: explains blur when it first appears */}
      <ScaffoldingToast
        hasBlurredSentences={hasBlurredSentences}
        bottomBarVisible={effectiveBottomVisible}
      />

      {/* Floating translation progress badge */}
      <TranslationProgress activity={translationActivity} syncActivity={syncActivity} />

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
