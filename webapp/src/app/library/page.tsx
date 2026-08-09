'use client';

import { useState, useEffect, useRef, useCallback, useMemo, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { FiPlus, FiSettings, FiSun, FiMoon, FiSearch } from 'react-icons/fi';
import { useSettingsStore, SUPPORTED_LANGUAGES } from '@/store/settingsStore';
import { useLibraryStore } from '@/store/libraryStore';
import { storageService } from '@/lib/db';
import { calculatePages, getParagraphsForPage } from '@/lib/pagination';
import { translatePage, warmupServer, waitForServer } from '@/services/translationService';
import { partialMD5 } from '@/lib/fileHash';
import { parseEpub } from '@/lib/epubParser';
import { ImportError, getErrorMessage } from '@/lib/importErrors';
import type { Book, BookContent, Paragraph } from '@/types/book';
import Logo from '@/components/Logo';
import BookGrid from './components/BookGrid';
import ImportDialog from './components/ImportDialog';
import DeleteConfirmDialog from './components/DeleteConfirmDialog';
import DuplicateBookDialog from './components/DuplicateBookDialog';
import BookZoomTransition from '@/components/BookZoomTransition';
import FeedbackButton from '@/components/FeedbackButton';
import DiscordButton from '@/components/DiscordButton';
import MobileNotSupportedBanner from '@/components/MobileNotSupportedBanner';
import VocabularyContent from '@/app/vocabulary/VocabularyContent';
import { useFullBookTranslation } from './hooks/useFullBookTranslation';
import { TranslationJobsModal } from './components/TranslationJobsModal';
import { TranslationJobsBadge } from './components/TranslationJobsBadge';

type ActiveTab = 'library' | 'vocabulary';

function ThemeToggle() {
  const { theme, setTheme } = useSettingsStore();
  const isDark = theme === 'dark' || (theme === 'system' && typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches);

  return (
    <button
      className="btn btn-ghost btn-sm hover:bg-base-content/15"
      onClick={() => setTheme(isDark ? 'light' : 'dark')}
      title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
    >
      {isDark ? <FiSun className="w-4 h-4" /> : <FiMoon className="w-4 h-4" />}
    </button>
  );
}

function LibraryContent() {
  const router = useRouter();
  const { books, setBooks, addBook, removeBook, updateBook, initialize, setBackgroundStatus, clearBackgroundStatus } = useLibraryStore();
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [bookToDelete, setBookToDelete] = useState<Book | null>(null);
  const [duplicateBook, setDuplicateBook] = useState<Book | null>(null);
  const [processingStatus, setProcessingStatus] = useState<Map<string, string>>(new Map());
  const [searchQuery, setSearchQuery] = useState('');
  const [filterAnimKey, setFilterAnimKey] = useState(0);
  const [langDropdownOpen, setLangDropdownOpen] = useState(false);
  const langDropdownRef = useRef<HTMLDivElement>(null);
  const { sourceLanguage, setSourceLanguage } = useSettingsStore();
  const [loadError, setLoadError] = useState<string | null>(null);
  const isSyncingRef = useRef(false);

  const searchParams = useSearchParams();
  const [animateEntrance, setAnimateEntrance] = useState(false);
  const [zoomingBook, setZoomingBook] = useState<{ book: Book; rect: DOMRect; coverUrl?: string } | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('library');

  const { jobs, startTranslation, stopTranslation, retryFailed, dismissJob } = useFullBookTranslation();
  const [showJobsModal, setShowJobsModal] = useState(false);
  const translatingBookIds = useMemo(() => new Set(
    Array.from(jobs.entries()).filter(([_, j]) => j.status === 'running' || j.status === 'retrying').map(([id]) => id)
  ), [jobs]);

  // Close language dropdown on click outside
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (langDropdownRef.current && !langDropdownRef.current.contains(e.target as Node)) {
        setLangDropdownOpen(false);
      }
    }
    if (langDropdownOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [langDropdownOpen]);

  // Detect ?fresh=1 param for post-login entrance animation
  useEffect(() => {
    if (searchParams.get('fresh') === '1') {
      setAnimateEntrance(true);
      window.history.replaceState(null, '', '/library');
    }
  }, [searchParams]);

  // Load books: IndexedDB is the source of truth (single local user).
  // `initialize()` hydrates the store once and seeds defaults only if empty.
  useEffect(() => {
    warmupServer();
    async function loadBooks() {
      // Guard against React StrictMode double-fire
      if (isSyncingRef.current) return;
      isSyncingRef.current = true;

      try {
        await initialize();
      } catch (error) {
        console.error('Failed to load books:', error);
        setLoadError('Could not load your library from local storage.');
        setBooks([]);
      } finally {
        setIsLoading(false);
      }
    }
    loadBooks();
  }, [initialize, setBooks]);

  // NOTE: Background translation resume-after-refresh was removed when we
  // stopped persisting the `processing` flag. If the user refreshes mid-import
  // the card unlocks and the remaining pages can be re-triggered via the
  // Translate button in the reader.

  const handleOpenBook = (book: Book, rect: DOMRect) => {
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) {
      router.push(`/reader?bookId=${book.id}`);
      return;
    }
    setZoomingBook({ book, rect, coverUrl: book.coverImageUrl });
  };

  const handleZoomComplete = useCallback(() => {
    if (zoomingBook) {
      router.push(`/reader?bookId=${zoomingBook.book.id}`);
    }
  }, [zoomingBook, router]);

  const handleDeleteBook = (book: Book) => {
    setBookToDelete(book);
  };

  const handleConfirmDelete = async (book: Book) => {
    // IndexedDB is the source of truth — delete the book row first. If it
    // fails, the card stays visible so the user can retry.
    try {
      await removeBook(book.id);
    } catch (error) {
      console.error('Failed to delete book:', error);
      alert('Could not delete this book. Try again.');
      return;
    }

    // Book row gone — best-effort clean up content cache and translations.
    // Failures here are non-fatal: the book is already removed.
    await Promise.allSettled([
      book.hash ? storageService.deleteBookContentByHash(book.hash) : Promise.resolve(),
      storageService.clearAllTranslations(book.id),
    ]).then(results => {
      for (const r of results) {
        if (r.status === 'rejected') console.error('Cleanup after delete failed:', r.reason);
      }
    });
  };

  // Number of pages to translate on initial import
  const INITIAL_PAGES_TO_TRANSLATE = 1;

  const updateStatus = (bookId: string, status: string) => {
    setProcessingStatus(prev => new Map(prev).set(bookId, status));
  };

  const clearProcessing = (bookId: string) => {
    setProcessingStatus(prev => {
      const next = new Map(prev);
      next.delete(bookId);
      return next;
    });
  };

  // Translate a single page in the background, saving results to IndexedDB.
  // (Alignment was removed from the phase pipeline; translations-only.)
  const translatePageBackground = async (
    book: Book,
    paragraphs: Paragraph[],
    pages: ReturnType<typeof calculatePages>,
    pageIndex: number
  ) => {
    const range = getParagraphsForPage(pages, pageIndex);
    if (!range) return;

    const pageParagraphs = paragraphs
      .slice(range.start, range.end)
      .map(p => ({ index: p.index, text: p.originalText }));

    console.log(`[Background] Translating page ${pageIndex + 1} (${pageParagraphs.length} paragraphs)...`);

    const { translations: results } = await translatePage(
      pageParagraphs,
      book.sourceLanguage,
      book.targetLanguage
    );

    for (const [index, translation] of results) {
      await storageService.saveTranslation(book.id, index, translation);
    }

    // Notify reader (if open) that new translations are available
    window.dispatchEvent(new CustomEvent('background-translations-saved', {
      detail: { bookId: book.id }
    }));

    console.log(`[Background] Page ${pageIndex + 1} complete`);
  };

  // Start translation in background after import (first 5 pages only)
  // Only the first page is locked (blocking); remaining pages translate unlocked.
  const startBackgroundTranslation = async (
    book: Book,
    paragraphs: Paragraph[],
    startFromPage: number = 0
  ) => {
    console.log(`[Background] Starting translation for "${book.title}"...`);

    // Wait for server to be ready before translating (handles cold starts)
    updateStatus(book.id, 'Preparing book...');
    const serverReady = await waitForServer();
    if (!serverReady) {
      console.warn(`[Background] Server not ready, skipping initial translation for "${book.title}"`);
      return;
    }

    const pages = calculatePages(paragraphs);
    const startPage = Math.min(startFromPage, pages.length - 1);
    const endPage = Math.min(startPage + INITIAL_PAGES_TO_TRANSLATE, pages.length);
    const totalPages = endPage - startPage;
    console.log(`[Background] Book has ${pages.length} pages, translating pages ${startPage + 1}–${endPage}`);

    // First page: translate while locked
    updateStatus(book.id, 'Preparing book...');
    try {
      await translatePageBackground(book, paragraphs, pages, startPage);
    } catch (error) {
      console.error(`[Background] Failed to translate first page:`, error);
    }

    // Unlock after first page
    clearProcessing(book.id);

    // Remaining pages: translate in background (unlocked, shown in pill only)
    if (startPage + 1 < endPage) {
      const totalRemaining = endPage - startPage - 1;
      for (let pageIndex = startPage + 1; pageIndex < endPage; pageIndex++) {
        const pageNum = pageIndex - startPage;
        setBackgroundStatus(book.id, `Translating page ${pageNum + 1}/${totalRemaining + 1}...`);
        try {
          await translatePageBackground(book, paragraphs, pages, pageIndex);
        } catch (error) {
          console.error(`[Background] Failed to translate page ${pageIndex + 1}:`, error);
        }
      }
      clearBackgroundStatus(book.id);
    }

    console.log(`[Background] Initial translation complete for "${book.title}" (pages ${startPage + 1}–${endPage})`);
  };

  const handleImport = async (
    file: File,
    title: string,
    sourceLanguage: string,
    targetLanguage: string
  ) => {
    try {
      // Validate file
      if (!file || file.size === 0) {
        throw new ImportError('File is empty', 'EMPTY_FILE');
      }

      const isEpub = file.name.toLowerCase().endsWith('.epub');
      const isTxt = file.name.toLowerCase().endsWith('.txt');

      if (!isEpub && !isTxt) {
        throw new ImportError('Unsupported file format', 'INVALID_FORMAT');
      }

      // Compute file hash for deduplication
      const hash = await partialMD5(file);
      console.log('[Import] File hash:', hash);

      // Check for duplicate — server is source of truth, and the in-memory
      // library was hydrated from it on mount.
      const existingBook = useLibraryStore.getState().books.find(b => b.hash === hash);
      if (existingBook) {
        console.log('[Import] Duplicate detected:', existingBook.title);
        setDuplicateBook(existingBook);
        return;
      }

      let paragraphs: Paragraph[];
      let coverImageUrl: string | undefined;
      let author: string | undefined;
      let publisher: string | undefined;
      let description: string | undefined;
      let series: string | undefined;
      let seriesIndex: number | undefined;
      let toc: BookContent['toc'];

      if (isEpub) {
        // Parse EPUB file
        const parsed = await parseEpub(file);
        paragraphs = parsed.paragraphs;
        author = parsed.author;

        // Convert blob URL to data URL so it persists across page reloads
        // (blob URLs are session-scoped and die when the page is closed)
        if (parsed.coverImageUrl?.startsWith('blob:')) {
          try {
            const res = await fetch(parsed.coverImageUrl);
            const blob = await res.blob();
            coverImageUrl = await new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onloadend = () => resolve(reader.result as string);
              reader.onerror = reject;
              reader.readAsDataURL(blob);
            });
          } catch {
            coverImageUrl = undefined;
          }
        } else {
          coverImageUrl = parsed.coverImageUrl;
        }
        publisher = parsed.publisher;
        description = parsed.description;
        series = parsed.series;
        seriesIndex = parsed.seriesIndex;
        toc = parsed.toc;
      } else {
        // Parse TXT file
        const text = await file.text();
        const rawParagraphs = text
          .split(/\n\s*\n/)
          .map(p => p.trim())
          .filter(p => p.length > 0);

        paragraphs = rawParagraphs.map((text, index) => ({
          index,
          originalText: text,
          status: 'pending' as const
        }));
      }

      // Create book metadata
      const book: Book = {
        id: crypto.randomUUID(),
        title,
        author,
        sourceLanguage,
        targetLanguage,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        progress: 0,
        paragraphCount: paragraphs.length,
        format: isEpub ? 'epub' : 'txt',
        coverImageUrl,
        hash,
        publisher,
        description,
        series,
        seriesIndex,
        processing: true,
      };

      // Create book content
      const content: BookContent = {
        bookId: book.id,
        paragraphs,
        toc,
      };

      // Local persistence — IndexedDB is the source of truth. Save the
      // content cache first (keyed by hash) so the reader can load it, then
      // persist the book row. Covers stay as dataURLs in coverImageUrl.
      if (book.hash) {
        try {
          await storageService.saveBookContentByHash(book.hash, content);
        } catch (error) {
          console.error('Failed to save book content locally:', error);
          throw new ImportError('Could not save book to your library', 'STORAGE_ERROR');
        }
      }

      // addBook writes through to IndexedDB and updates the store.
      // book.processing is true, so the card renders locked.
      await addBook(book);
      updateStatus(book.id, 'Preparing book...');

      // Background translate (async, don't block import). The `processing`
      // flag lives only in memory now; a refresh mid-import simply unlocks
      // the card and the user can re-trigger translation from the reader.
      const postImportWork = async () => {
        try {
          await startBackgroundTranslation(book, paragraphs, 0);
        } catch (error) {
          console.error('[Import] Post-import work failed:', error);
        } finally {
          updateBook(book.id, { processing: false });
        }
      };

      postImportWork();
    } catch (error) {
      console.error('Failed to import file:', error);
      const message = getErrorMessage(error);
      alert(message);
    }
  };

  const handleOpenDuplicate = (book: Book) => {
    setDuplicateBook(null);
    router.push(`/reader?bookId=${book.id}`);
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
      <MobileNotSupportedBanner />
      {/* Fixed header */}
      <header
        className={`sticky top-0 z-20 bg-base-200 ${animateEntrance ? 'animate-header-fade' : ''}`}
        style={animateEntrance ? { animation: 'headerFadeIn 300ms ease-out forwards' } : undefined}
      >
        <div className="navbar px-4">
          <div className="flex-1 flex items-center gap-3">
            <Logo variant="wordmark" height={56} />
            <div className="relative" ref={langDropdownRef}>
              <button
                type="button"
                className="flex items-center gap-1.5 text-sm text-base-content/50 hover:text-base-content transition-colors cursor-pointer"
                onClick={() => setLangDropdownOpen(!langDropdownOpen)}
              >
                <span>I&apos;m learning</span>
                <span className="font-medium text-base-content">{SUPPORTED_LANGUAGES.find(l => l.code === sourceLanguage)?.name ?? sourceLanguage}</span>
                <svg className={`w-3 h-3 text-base-content/40 transition-transform ${langDropdownOpen ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" /></svg>
              </button>
              {langDropdownOpen && (
                <div className="absolute top-full left-0 mt-1 py-1 bg-base-200 border border-base-content/8 rounded-xl shadow-lg z-20 min-w-[160px]">
                  {SUPPORTED_LANGUAGES.filter(l => l.code !== 'en').map(({ code, name, flagCode }) => (
                    <button
                      key={code}
                      className={`flex items-center gap-2 w-full px-4 py-2 text-sm text-left hover:bg-base-content/5 transition-colors ${sourceLanguage === code ? 'text-primary font-medium' : 'text-base-content'}`}
                      onClick={() => { setSourceLanguage(code); setFilterAnimKey(k => k + 1); setLangDropdownOpen(false); }}
                    >
                      <span className={`fi fi-${flagCode}`} />
                      {name}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
          <div className="flex-none gap-2">
            {activeTab === 'library' && (
              <button
                className="btn btn-primary btn-sm"
                onClick={() => setIsImportOpen(true)}
              >
                <FiPlus className="w-4 h-4" />
                Import
              </button>
            )}
            <ThemeToggle />
            <FeedbackButton />
            <DiscordButton />
            <button
              className="btn btn-ghost btn-sm hover:bg-base-content/15"
              onClick={() => router.push('/settings')}
              title="Account settings"
            >
              <FiSettings className="w-4 h-4" />
            </button>
          </div>
        </div>
        {/* Tab bar */}
        <div className="border-b border-base-content/8 px-4">
          <div className="flex gap-0">
            <button
              className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${activeTab === 'library' ? 'border-primary text-primary' : 'border-transparent text-base-content/50 hover:text-base-content/70'}`}
              onClick={() => setActiveTab('library')}
            >
              Library
            </button>
            <button
              className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${activeTab === 'vocabulary' ? 'border-primary text-primary' : 'border-transparent text-base-content/50 hover:text-base-content/70'}`}
              onClick={() => setActiveTab('vocabulary')}
            >
              Vocabulary
            </button>
          </div>
        </div>
      </header>

      {/* Main content */}
      {activeTab === 'library' ? (
        <main className="container mx-auto p-4">
          {loadError && (
            <div className="alert alert-error mb-4">
              <span>{loadError}</span>
            </div>
          )}
          {books.length > 0 && (
            <div className="flex items-center gap-2 mb-6">
              <div className="relative max-w-xs flex-1">
                <FiSearch className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-base-content/30" />
                <input
                  type="text"
                  placeholder="Search books..."
                  className="w-full py-2 pl-10 pr-4 rounded-full bg-base-200 border border-base-content/8 text-sm text-base-content placeholder:text-base-content/30 focus:outline-none focus:border-primary/40 focus:ring-1 focus:ring-primary/20 transition-all"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
            </div>
          )}
          <BookGrid
          key={filterAnimKey}
          animate={animateEntrance || filterAnimKey > 0}
          books={books.filter((b) => {
            if (b.sourceLanguage !== sourceLanguage) return false;
            if (!searchQuery.trim()) return true;
            const q = searchQuery.toLowerCase();
            const langName = SUPPORTED_LANGUAGES.find(l => l.code === b.sourceLanguage)?.name.toLowerCase() ?? '';
            return (
              b.title.toLowerCase().includes(q) ||
              (b.author?.toLowerCase().includes(q) ?? false) ||
              b.sourceLanguage.toLowerCase().includes(q) ||
              langName.includes(q)
            );
          }).sort((a, b) => {
            const langA = SUPPORTED_LANGUAGES.find(l => l.code === a.sourceLanguage)?.name ?? a.sourceLanguage;
            const langB = SUPPORTED_LANGUAGES.find(l => l.code === b.sourceLanguage)?.name ?? b.sourceLanguage;
            return langA.localeCompare(langB);
          })}
          onOpenBook={handleOpenBook}
          onDeleteBook={handleDeleteBook}
          processingStatus={processingStatus}
          isSearchResult={searchQuery.trim().length > 0}
          onTranslateBook={startTranslation}
          translatingBookIds={translatingBookIds}
        />
        </main>
      ) : (
        <VocabularyContent onNavigateToLibrary={() => setActiveTab('library')} />
      )}

      {/* Floating status pill (book import only) */}
      {(() => {
        const processingEntry = Array.from(processingStatus.entries())[0];
        if (!processingEntry) return null;
        return (
          <div className="fixed bottom-4 right-4 z-30 flex items-center gap-2 px-3 py-1.5 rounded-full bg-base-300/90 backdrop-blur-sm shadow-md text-xs text-base-content/70">
            <span className="loading loading-spinner loading-xs"></span>
            <span>{processingEntry[1]}</span>
          </div>
        );
      })()}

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

      {/* Duplicate book dialog */}
      <DuplicateBookDialog
        book={duplicateBook}
        isOpen={duplicateBook !== null}
        onClose={() => setDuplicateBook(null)}
        onOpenBook={handleOpenDuplicate}
      />

      {/* Book zoom transition overlay */}
      {zoomingBook && (
        <BookZoomTransition
          rect={zoomingBook.rect}
          coverUrl={zoomingBook.coverUrl}
          onComplete={handleZoomComplete}
        />
      )}

      {/* Full-book translation jobs badge and modal */}
      <TranslationJobsBadge
        jobs={jobs}
        onClick={() => setShowJobsModal(true)}
      />

      {showJobsModal && (
        <TranslationJobsModal
          jobs={jobs}
          books={books}
          onStop={stopTranslation}
          onRetry={retryFailed}
          onDismiss={dismissJob}
          onClose={() => setShowJobsModal(false)}
        />
      )}
    </div>
  );
}

export default function LibraryPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen flex items-center justify-center">
        <span className="loading loading-spinner loading-lg"></span>
      </div>
    }>
      <LibraryContent />
    </Suspense>
  );
}
