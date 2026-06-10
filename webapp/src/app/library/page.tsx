'use client';

import { useState, useEffect, useRef, useCallback, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { FiPlus, FiLogOut, FiSettings, FiSun, FiMoon, FiSearch } from 'react-icons/fi';
import { useSettingsStore, SUPPORTED_LANGUAGES } from '@/store/settingsStore';
import { createClient } from '@/lib/supabase/client';
import { useLibraryStore } from '@/store/libraryStore';
import { storageService, clearAllLocalData, ensureLocalDataBelongsToUser } from '@/lib/db';
import { partialMD5 } from '@/lib/fileHash';
import { parseEpub } from '@/lib/epubParser';
import { ImportError, getErrorMessage } from '@/lib/importErrors';
import { trackEvent, trackOnce } from '@/lib/analytics';
import { syncBookToServer, removeUserBook, uploadAndSaveBookCover, uploadBookContentToStorage, loadLibraryData, deleteBookStorageData, dismissDefaultBookByBookId } from '@/lib/db/actions';
import { getWordLookupQuota, createCheckoutUrl } from '@/lib/db/subscription-actions';
import type { Book, BookContent, Paragraph } from '@/types/book';
import Logo from '@/components/Logo';
import LibraryGreeting from './components/LibraryGreeting';
import BookGrid from './components/BookGrid';
import ImportDialog from './components/ImportDialog';
import DeleteConfirmDialog from './components/DeleteConfirmDialog';
import DuplicateBookDialog from './components/DuplicateBookDialog';
import SignOutDialog from './components/SignOutDialog';
import QuotaBadge from './components/QuotaBadge';
import BookZoomTransition from '@/components/BookZoomTransition';
import FeedbackButton from '@/components/FeedbackButton';
import DiscordButton from '@/components/DiscordButton';
import MobileNotSupportedBanner from '@/components/MobileNotSupportedBanner';
import VocabularyContent from '@/app/vocabulary/VocabularyContent';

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

function UpgradePill() {
  const [loading, setLoading] = useState(false)

  const handleUpgrade = async () => {
    setLoading(true)
    try {
      const url = await createCheckoutUrl()
      window.location.href = url
    } catch (e) {
      console.error('Upgrade failed:', e)
      setLoading(false)
    }
  }

  return (
    <button
      className="btn btn-primary btn-xs gap-1"
      onClick={handleUpgrade}
      disabled={loading}
    >
      {loading ? (
        <span className="loading loading-spinner loading-xs" />
      ) : (
        'Upgrade'
      )}
    </button>
  )
}

function LibraryContent() {
  const router = useRouter();
  const { books, setBooks, addBook, removeBook } = useLibraryStore();
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [bookToDelete, setBookToDelete] = useState<Book | null>(null);
  const [duplicateBook, setDuplicateBook] = useState<Book | null>(null);
  const [quota, setQuota] = useState<{ used: number; limit: number; remaining: number; tier: 'free' | 'pro' | 'dev' } | null>(null);
  const [isSignOutOpen, setIsSignOutOpen] = useState(false);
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

  // Load books: Postgres is the source of truth. No local-first rendering,
  // no push-on-load, no reconciler. Just fetch and display.
  useEffect(() => {
    async function loadBooks() {
      // Guard against React StrictMode double-fire
      if (isSyncingRef.current) return;
      isSyncingRef.current = true;

      try {
        // Ensure IDB cache belongs to the current user (clears on user-switch)
        const supabase = createClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (user) {
          await ensureLocalDataBelongsToUser(user.id);
        }

        // Seed defaults first so they appear in the same fetch, then read
        // the authoritative user book list.
        const serverBooks = await loadLibraryData();

        const hydrated: Book[] = serverBooks
          // Skip invalid rows (no hash or no paragraph count = unusable)
          .filter(sb => sb.hash && sb.paragraphCount)
          .map(sb => {
            const estimatedPages = Math.max(1, Math.ceil((sb.paragraphCount ?? 0) / 12));
            const lastPage = sb.lastPage ?? 0;
            const progress = estimatedPages > 1 ? Math.min(lastPage / (estimatedPages - 1), 1) : 0;
            return {
              id: sb.bookId,
              title: sb.title ?? 'Untitled',
              author: sb.author ?? undefined,
              sourceLanguage: sb.language ?? 'nl',
              targetLanguage: sb.targetLanguage ?? 'en',
              createdAt: sb.addedAt?.getTime?.() ?? Date.now(),
              updatedAt: Date.now(),
              paragraphCount: sb.paragraphCount ?? 0,
              lastPage,
              progress,
              format: (sb.format as 'epub' | 'txt' | 'pdf') ?? 'txt',
              coverImageUrl: sb.coverUrl ?? undefined,
              hash: sb.hash ?? undefined,
              contentStartIndex: sb.contentStartIndex ?? undefined,
            } satisfies Book;
          });

        setBooks(hydrated);
      } catch (error) {
        console.error('Failed to load books:', error);
        setLoadError('Could not load your library. Check your connection and reload the page.');
        setBooks([]);
      } finally {
        setIsLoading(false);
      }
    }
    loadBooks();
  }, [setBooks]);

  useEffect(() => {
    getWordLookupQuota().then(setQuota).catch(err =>
      console.error('Failed to fetch quota:', err)
    )
  }, [])

  // NOTE: Background translation resume-after-refresh was removed when we
  // stopped persisting the `processing` flag. If the user refreshes mid-import
  // the card unlocks and the remaining pages can be re-triggered via the
  // Translate button in the reader.

  const handleOpenBook = (book: Book, rect: DOMRect) => {
    const timeSinceImportMs = book.createdAt ? Date.now() - book.createdAt : undefined;
    trackEvent('book_opened', {
      bookId: book.id,
      language: book.sourceLanguage,
      timeSinceImportMs,
    });
    trackOnce('first_book_opened', {
      bookId: book.id,
      language: book.sourceLanguage,
    });

    // Warm the content cache while the user is navigating
    if (book.hash) {
      const estimatedPages = Math.max(1, Math.ceil((book.paragraphCount ?? 0) / 12));
      const startPage = Math.max(0, Math.min(book.lastPage ?? 0, estimatedPages - 1));
      fetch(`/api/books/content/${book.hash}?page=${startPage + 1}`).catch(() => {});
    }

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
    // Server delete is the authoritative step — if it fails, the card stays
    // visible so the user can retry. No local mutation until the server
    // confirms the deletion.
    try {
      await removeUserBook(book.id, book.hash);
    } catch (error) {
      console.error('Failed to delete book on server:', error);
      alert('Could not delete this book. Check your connection and try again.');
      return;
    }

    // Server delete succeeded — mutate in-memory state and best-effort clean
    // up caches and cloud storage. Failures here are non-fatal: the book is
    // already gone from the user's library.
    removeBook(book.id);

    await Promise.allSettled([
      dismissDefaultBookByBookId(book.id),
      book.hash ? deleteBookStorageData(book.id, book.hash) : Promise.resolve(),
      book.hash ? storageService.deleteBookContentByHash(book.hash) : Promise.resolve(),
    ]).then(results => {
      for (const r of results) {
        if (r.status === 'rejected') console.error('Cleanup after delete failed:', r.reason);
      }
    });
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
      const isPdf = file.name.toLowerCase().endsWith('.pdf');

      if (!isEpub && !isTxt && !isPdf) {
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
      } else if (isPdf) {
        // Parse PDF file via server-side microservice
        const formData = new FormData();
        formData.set('file', file);
        const res = await fetch('/api/books/import/pdf', {
          method: 'POST',
          body: formData,
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({ error: 'Unknown error' }));
          throw new ImportError(err.error ?? 'Failed to parse PDF', 'PARSE_ERROR');
        }
        const parsed = await res.json();
        paragraphs = parsed.paragraphs;
        author = parsed.author;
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
        format: isEpub ? 'epub' : isPdf ? 'pdf' : 'txt',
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

      // Server is the source of truth — create the row there FIRST so a
      // subsequent reload reflects reality. Failure here aborts the import.
      // Hash-based dedup may resolve to a canonical serverBookId that differs
      // from the client-generated UUID; adopt whichever the server returns.
      try {
        const { bookId: serverBookId } = await syncBookToServer({
          id: book.id,
          title: book.title,
          author: book.author,
          language: book.sourceLanguage,
          targetLanguage: book.targetLanguage,
          hash: book.hash,
          format: book.format ?? 'txt',
          paragraphCount: book.paragraphCount,
        });
        if (serverBookId !== book.id) {
          book.id = serverBookId;
          content.bookId = serverBookId;
        }
      } catch (err) {
        console.error('Failed to sync book to server:', err);
        throw new ImportError('Could not save book to your library', 'STORAGE_ERROR');
      }

      // Cache content in IDB (keyed by hash) for fast reader load.
      try {
        if (book.hash) {
          await storageService.saveBookContentByHash(book.hash, content);
        }
      } catch (error) {
        console.error('Failed to cache book content locally:', error);
        // Non-fatal — reader will download from Supabase Storage instead.
      }

      // Add to in-memory store (book.processing is true, so card renders locked)
      addBook(book);
      trackEvent('book_imported', { format: book.format, language: book.sourceLanguage });

      // Upload book content to Supabase Storage (for cross-device sync)
      if (book.hash) {
        try {
          await uploadBookContentToStorage(book.hash, content);
        } catch (err) {
          console.error('Failed to upload book content to storage:', err);
        }
      }

      // Upload cover to Supabase Storage (fire-and-forget)
      if (coverImageUrl) {
        uploadAndSaveBookCover(book.id, coverImageUrl).catch(err =>
          console.error('Failed to upload cover:', err)
        );
      }

      // Clear processing flag and navigate to reader
      useLibraryStore.getState().updateBook(book.id, { processing: false });
      router.push(`/reader?bookId=${book.id}`);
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
            {quota && <QuotaBadge used={quota.used} limit={quota.limit} tier={quota.tier} />}
            {quota?.tier === 'free' && <UpgradePill />}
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
            <button
              className="btn btn-ghost btn-sm hover:bg-base-content/15"
              onClick={() => setIsSignOutOpen(true)}
              title="Sign out"
            >
              <FiLogOut className="w-4 h-4" />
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
          <LibraryGreeting />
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
          isSearchResult={searchQuery.trim().length > 0}
        />
        </main>
      ) : (
        <VocabularyContent onNavigateToLibrary={() => setActiveTab('library')} />
      )}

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

      {/* Sign out confirmation dialog */}
      <SignOutDialog
        isOpen={isSignOutOpen}
        onClose={() => setIsSignOutOpen(false)}
        onConfirm={async () => {
          await clearAllLocalData()
          const supabase = createClient()
          await supabase.auth.signOut()
          router.push('/login')
        }}
      />


      {/* Book zoom transition overlay */}
      {zoomingBook && (
        <BookZoomTransition
          rect={zoomingBook.rect}
          coverUrl={zoomingBook.coverUrl}
          onComplete={handleZoomComplete}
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
