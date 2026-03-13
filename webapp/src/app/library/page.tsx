'use client';

import { useState, useEffect, useRef, useCallback, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { FiPlus, FiLogOut, FiSettings, FiSun, FiMoon, FiSearch } from 'react-icons/fi';
import { useSettingsStore, SUPPORTED_LANGUAGES } from '@/store/settingsStore';
import { createClient } from '@/lib/supabase/client';
import { useLibraryStore } from '@/store/libraryStore';
import { storageService } from '@/lib/db';
import { calculatePages, getParagraphsForPage } from '@/lib/pagination';
import { translatePage, alignTranslations, warmupServer, waitForServer, detectContentStart } from '@/services/translationService';
import { partialMD5 } from '@/lib/fileHash';
import { parseEpub } from '@/lib/epubParser';
import { ImportError, getErrorMessage } from '@/lib/importErrors';
import { trackEvent } from '@/lib/analytics';
import { syncBookToServer, removeUserBook, uploadAndSaveBookCover, uploadBookContentToStorage, getUserBooks, seedDefaultBooksForUser, downloadBookContentFromStorage, deleteBookStorageData, dismissDefaultBookByBookId, ensureBooksSynced } from '@/lib/db/actions';
import { getTranslationQuota } from '@/lib/db/subscription-actions';
import type { Book, BookContent, Paragraph, TOCItem } from '@/types/book';
import Logo from '@/components/Logo';
import BookGrid from './components/BookGrid';
import ImportDialog from './components/ImportDialog';
import DeleteConfirmDialog from './components/DeleteConfirmDialog';
import DuplicateBookDialog from './components/DuplicateBookDialog';
import SignOutDialog from './components/SignOutDialog';
import QuotaBadge from './components/QuotaBadge';
import WelcomeModal from './components/WelcomeModal';
import BookZoomTransition from '@/components/BookZoomTransition';

const GREETINGS_WITH_NAME: [string, string][] = [
  ['Hey ', ', ready to read?'],
  ['Welcome back, ', '!'],
  ['Good to see you, ', '.'],
  ['Happy reading, ', '!'],
  ['What are we reading today, ', '?'],
  ['Pick up where you left off, ', '.'],
  ['Your books missed you, ', '.'],
  ['Another chapter awaits, ', '.'],
  ['Dive back in, ', '.'],
  ['One more page, ', '?'],
  ["Let's keep reading, ", '.'],
  ['New words await, ', '.'],
  ['Time to read, ', '.'],
  ['Every page counts, ', '.'],
  ['The next chapter is calling, ', '.'],
  ['Every sentence teaches something, ', '.'],
]

const GREETINGS_GENERIC = [
  'Ready to read?',
  'Welcome back!',
  'Happy reading!',
  'What are we reading today?',
  'Pick up where you left off.',
  'Another chapter awaits.',
  'Dive back in.',
  'One more page?',
  'New words await.',
  'Time to read.',
  'Every page counts.',
  'The next chapter is calling.',
  'Every sentence teaches something.',
]

function pickGreeting(name: string | null): React.ReactNode {
  if (name) {
    const [before, after] = GREETINGS_WITH_NAME[Math.floor(Math.random() * GREETINGS_WITH_NAME.length)]
    return <>{before}<span className="text-primary">{name}</span>{after}</>
  }
  return GREETINGS_GENERIC[Math.floor(Math.random() * GREETINGS_GENERIC.length)]
}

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
  const { books, setBooks, addBook, removeBook, updateBook, backgroundStatus, setBackgroundStatus, clearBackgroundStatus } = useLibraryStore();
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [bookToDelete, setBookToDelete] = useState<Book | null>(null);
  const [duplicateBook, setDuplicateBook] = useState<Book | null>(null);
  const [quota, setQuota] = useState<{ used: number; limit: number; isPro: boolean } | null>(null);
  const [syncStatus, setSyncStatus] = useState<string | null>(null);
  const [isSignOutOpen, setIsSignOutOpen] = useState(false);
  const [processingStatus, setProcessingStatus] = useState<Map<string, string>>(new Map());
  const [searchQuery, setSearchQuery] = useState('');
  const [greeting, setGreeting] = useState<React.ReactNode | null>(null);
  const isSyncingRef = useRef(false);

  const searchParams = useSearchParams();
  const [animateEntrance, setAnimateEntrance] = useState(false);
  const [zoomingBook, setZoomingBook] = useState<{ book: Book; rect: DOMRect; coverUrl?: string } | null>(null);

  // Detect ?fresh=1 param for post-login entrance animation
  useEffect(() => {
    if (searchParams.get('fresh') === '1') {
      setAnimateEntrance(true);
      window.history.replaceState(null, '', '/library');
    }
  }, [searchParams]);

  // Load books: merge local IndexedDB with server-side book list
  useEffect(() => {
    warmupServer();
    async function loadBooks() {
      try {
        // Load local books first (fast)
        const localBooks = await storageService.getAllBooks();
        setBooks(localBooks);
        setIsLoading(false);

        // Sync from server in background (guard against StrictMode double-fire)
        if (isSyncingRef.current) return;
        isSyncingRef.current = true;

        // Phase 1: Push local books to server (ensure-synced)
        const freshLocalBooks = await storageService.getAllBooks();
        const localBooksForSync = freshLocalBooks.map(b => ({
          id: b.id,
          title: b.title,
          author: b.author,
          language: b.sourceLanguage,
          targetLanguage: b.targetLanguage,
          hash: b.hash,
          format: b.format ?? 'txt',
          paragraphCount: b.paragraphCount,
        }));

        const [, serverBooks] = await Promise.all([
          ensureBooksSynced(localBooksForSync),
          getUserBooks(),
          seedDefaultBooksForUser(),
        ]);

        // Phase 2: Pull server books missing locally
        const localIds = new Set(freshLocalBooks.map(b => b.id));
        const localHashes = new Set(freshLocalBooks.map(b => b.hash).filter(Boolean));
        const missingBooks = serverBooks.filter(sb =>
          !localIds.has(sb.bookId) && (!sb.hash || !localHashes.has(sb.hash))
        );

        if (missingBooks.length === 0) return;

        let synced = 0;
        setSyncStatus(`Syncing books...`);

        for (const sb of missingBooks) {
          try {
            if (!sb.hash) continue;
            const content = await downloadBookContentFromStorage(sb.hash);
            if (!content) continue;

            const book: Book = {
              id: sb.bookId,
              title: sb.title ?? 'Untitled',
              author: sb.author ?? undefined,
              sourceLanguage: sb.language ?? 'nl',
              targetLanguage: sb.targetLanguage ?? 'en',
              createdAt: Date.now(),
              updatedAt: Date.now(),
              progress: 0,
              paragraphCount: sb.paragraphCount ?? 0,
              lastPage: sb.lastPage ?? 0,
              format: (sb.format as 'epub' | 'txt') ?? 'txt',
              coverImageUrl: sb.coverUrl ?? undefined,
              hash: sb.hash ?? undefined,
              translationHidden: sb.translationHidden ?? undefined,
            };

            // Ensure content bookId matches the synced book's ID
            // (may differ if server resolved a different canonical ID via hash dedup)
            const typedContent = content as BookContent;
            typedContent.bookId = sb.bookId;

            await storageService.saveBook(book);
            await storageService.saveBookContent(typedContent);
            addBook(book);
            synced++;
            setSyncStatus(`Synced ${synced} book${synced > 1 ? 's' : ''}...`);
          } catch (err) {
            console.error(`Failed to sync book ${sb.bookId}:`, err);
          }
        }
        setSyncStatus(null);
      } catch (error) {
        console.error('Failed to load books:', error);
      } finally {
        setIsLoading(false);
      }
    }
    loadBooks();
  }, [setBooks, addBook]);

  useEffect(() => {
    getTranslationQuota().then(setQuota).catch(err =>
      console.error('Failed to fetch quota:', err)
    )
  }, [])

  useEffect(() => {
    const supabase = createClient()
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (user) {
        const name = user.user_metadata?.first_name || user.user_metadata?.full_name?.split(/\s+/)[0] || null
        setGreeting(pickGreeting(name))
      }
    })
  }, [])

  // Resume background translation for books that were interrupted (e.g. page refresh)
  const resumedRef = useRef(false);
  useEffect(() => {
    if (isLoading || resumedRef.current) return;
    resumedRef.current = true;

    const processingBooks = books.filter(b => b.processing);
    if (processingBooks.length === 0) return;

    for (const book of processingBooks) {
      (async () => {
        try {
          const content = await storageService.getBookContent(book.id);
          if (!content) {
            // No content — just clear the flag
            updateBook(book.id, { processing: false });
            return;
          }

          const paragraphs = content.paragraphs;
          const pages = calculatePages(paragraphs);
          const contentStartPage = book.contentStartIndex
            ? Math.max(0, pages.findIndex(p => p.endParagraphIdx > book.contentStartIndex!))
            : 0;

          // Find first page without translations to resume from
          let resumeFromPage = contentStartPage;
          for (let i = contentStartPage; i < Math.min(contentStartPage + INITIAL_PAGES_TO_TRANSLATE, pages.length); i++) {
            const range = getParagraphsForPage(pages, i);
            if (!range) continue;
            const firstParaIndex = paragraphs[range.start]?.index;
            if (firstParaIndex === undefined) continue;
            const existing = await storageService.getTranslation(book.id, firstParaIndex);
            if (!existing) break;
            resumeFromPage = i + 1;
          }

          const endPage = Math.min(contentStartPage + INITIAL_PAGES_TO_TRANSLATE, pages.length);
          if (resumeFromPage >= endPage) {
            // All pages already translated — just clear the flag
            book.processing = false;
            await storageService.saveBook(book);
            updateBook(book.id, { processing: false });
            return;
          }

          console.log(`[Resume] Resuming translation for "${book.title}" from page ${resumeFromPage + 1}`);
          await startBackgroundTranslation(book, paragraphs, resumeFromPage);
        } catch (error) {
          console.error(`[Resume] Failed to resume translation for "${book.title}":`, error);
        } finally {
          book.processing = false;
          await storageService.saveBook(book);
          updateBook(book.id, { processing: false });
          setProcessingStatus(prev => {
            const next = new Map(prev);
            next.delete(book.id);
            return next;
          });
        }
      })();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoading]);

  const handleOpenBook = (book: Book, rect: DOMRect) => {
    const timeSinceImportMs = book.createdAt ? Date.now() - book.createdAt : undefined;
    trackEvent('book_opened', {
      bookId: book.id,
      language: book.sourceLanguage,
      timeSinceImportMs,
    });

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
    try {
      await storageService.deleteBook(book.id);
      removeBook(book.id);
      // Sync deletion to server
      try {
        await removeUserBook(book.id, book.hash);
      } catch (err) {
        console.error('Failed to sync deletion to server:', err);
      }

      // Clean up Storage data
      if (book.hash) {
        try {
          await deleteBookStorageData(book.id, book.hash);
        } catch (err) {
          console.error('Failed to delete storage data:', err);
        }
      }

      // Dismiss default book so it doesn't reappear
      try {
        await dismissDefaultBookByBookId(book.id);
      } catch (err) {
        console.error('Failed to dismiss default book:', err);
      }
    } catch (error) {
      console.error('Failed to delete book:', error);
    }
  };

  // Number of pages to translate on initial import
  const INITIAL_PAGES_TO_TRANSLATE = 5;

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

  // Translate and align a single page, saving results to IndexedDB
  const translateAndAlignPage = async (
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

    let results = await translatePage(
      pageParagraphs,
      book.sourceLanguage,
      book.targetLanguage
    );

    try {
      const { translations: alignedResults } = await alignTranslations(
        results,
        book.sourceLanguage,
        book.targetLanguage
      );
      results = alignedResults;
    } catch (error) {
      console.warn(`[Background] Alignment failed for page ${pageIndex + 1}, saving without alignments:`, error);
    }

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
    updateStatus(book.id, 'Warming up server...');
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

    // First page: translate + align while locked
    updateStatus(book.id, 'Translating first page...');
    try {
      await translateAndAlignPage(book, paragraphs, pages, startPage);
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
          await translateAndAlignPage(book, paragraphs, pages, pageIndex);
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

      // Check for duplicate
      const existingBook = await storageService.getBookByHash(hash);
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
        translationHidden: false,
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

      // Save to IndexedDB
      try {
        await storageService.saveBook(book);
        await storageService.saveBookContent(content);
      } catch (error) {
        console.error('Failed to save book:', error);
        throw new ImportError('Failed to save book to storage', 'STORAGE_ERROR');
      }

      // Add to store (book.processing is already true, so it renders locked)
      addBook(book);
      updateStatus(book.id, 'Preparing book...');
      trackEvent('book_imported', { format: book.format, language: book.sourceLanguage });

      // Sync to server (await to ensure book is in DB)
      try {
        await syncBookToServer({
          id: book.id,
          title: book.title,
          author: book.author,
          language: book.sourceLanguage,
          targetLanguage: book.targetLanguage,
          hash: book.hash,
          format: book.format ?? 'txt',
          paragraphCount: book.paragraphCount,
        });
      } catch (err) {
        console.error('Failed to sync book to server:', err);
      }

      // Upload book content to Supabase Storage
      if (book.hash) {
        try {
          await uploadBookContentToStorage(book.hash, content);
        } catch (err) {
          console.error('Failed to upload book content to storage:', err);
        }
      }

      // Upload cover to Supabase Storage (fire-and-forget)
      // coverImageUrl is already a data URL at this point
      if (coverImageUrl) {
        uploadAndSaveBookCover(book.id, coverImageUrl).catch(err =>
          console.error('Failed to upload cover:', err)
        );
      }

      // Detect content start + background translate (async, don't block import)
      const postImportWork = async () => {
        try {
          // Detect content start for EPUB files
          let contentStartPage = 0;
          if (isEpub && paragraphs.length >= 10) {
            updateStatus(book.id, 'Detecting content start...');
            try {
              const tocLabels: string[] = [];
              function flattenToc(items: TOCItem[]) {
                for (const item of items) {
                  tocLabels.push(item.label);
                  if (item.subitems) flattenToc(item.subitems);
                }
              }
              if (toc) flattenToc(toc);

              let detectParagraphs: { index: number; text: string; elementType?: string }[];

              if (tocLabels.length > 0) {
                detectParagraphs = paragraphs.slice(0, 500)
                  .filter(p => p.elementType === 'heading' || p.elementType === 'title')
                  .map(p => ({
                    index: p.index,
                    text: p.originalText,
                    elementType: p.elementType
                  }));
              } else {
                detectParagraphs = paragraphs.slice(0, 80).map(p => ({
                  index: p.index,
                  text: p.originalText.slice(0, 150),
                  elementType: p.elementType
                }));
              }

              const result = await detectContentStart(detectParagraphs, tocLabels);

              if (result.contentStartIndex > 0) {
                book.contentStartIndex = result.contentStartIndex;
                await storageService.saveBook(book);
                updateBook(book.id, { contentStartIndex: result.contentStartIndex });

                const allPages = calculatePages(paragraphs);
                contentStartPage = allPages.findIndex(
                  p => p.endParagraphIdx > result.contentStartIndex
                );
                if (contentStartPage < 0) contentStartPage = 0;

                console.log(`[Import] Content starts at paragraph ${result.contentStartIndex} (page ${contentStartPage + 1}): "${result.label}"`);
              }
            } catch (error) {
              console.warn('[Import] Content start detection failed, using page 1:', error);
            }
          }

          // Translate + align first pages (clears card lock after first page)
          await startBackgroundTranslation(book, paragraphs, contentStartPage);
        } finally {
          // Clear persisted processing flag
          book.processing = false;
          await storageService.saveBook(book);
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
      {/* Header */}
      <header
        className={`navbar bg-base-200 px-4 ${animateEntrance ? 'animate-header-fade' : ''}`}
        style={animateEntrance ? { animation: 'headerFadeIn 300ms ease-out forwards' } : undefined}
      >
        <div className="flex-1 flex items-center gap-3">
          <Logo variant="wordmark" height={24} />
          {quota && <QuotaBadge used={quota.used} limit={quota.limit} isPro={quota.isPro} />}
        </div>
        <div className="flex-none gap-2">
          <button
            className="btn btn-primary btn-sm"
            onClick={() => setIsImportOpen(true)}
          >
            <FiPlus className="w-4 h-4" />
            Import
          </button>
          <ThemeToggle />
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
      </header>

      {/* Main content */}
      <main className="container mx-auto p-4">
        {greeting && (
          <p className="text-base-content/60 text-lg font-medium mb-4" style={{ fontFamily: 'var(--font-sora), sans-serif' }}>{greeting}</p>
        )}
        {books.length > 0 && (
          <div className="relative mb-6 max-w-xs">
            <FiSearch className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-base-content/30" />
            <input
              type="text"
              placeholder="Search books..."
              className="w-full py-2 pl-10 pr-4 rounded-full bg-base-200 border border-base-content/8 text-sm text-base-content placeholder:text-base-content/30 focus:outline-none focus:border-primary/40 focus:ring-1 focus:ring-primary/20 transition-all"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        )}
        <BookGrid
          animate={animateEntrance}
          books={searchQuery.trim()
            ? books.filter((b) => {
                const q = searchQuery.toLowerCase();
                const langName = SUPPORTED_LANGUAGES.find(l => l.code === b.sourceLanguage)?.name.toLowerCase() ?? '';
                return (
                  b.title.toLowerCase().includes(q) ||
                  (b.author?.toLowerCase().includes(q) ?? false) ||
                  b.sourceLanguage.toLowerCase().includes(q) ||
                  langName.includes(q)
                );
              })
            : books
          }
          onOpenBook={handleOpenBook}
          onDeleteBook={handleDeleteBook}
          processingStatus={processingStatus}
          isSearchResult={searchQuery.trim().length > 0}
        />
      </main>

      {/* Floating status pill (sync, processing, or background translation) */}
      {(() => {
        const processingEntry = Array.from(processingStatus.entries())[0];
        const backgroundEntry = Array.from(backgroundStatus.entries())[0];
        const statusText = processingEntry?.[1] ?? backgroundEntry?.[1] ?? syncStatus;
        if (!statusText) return null;
        return (
          <div className="fixed bottom-4 right-4 z-30 flex items-center gap-2 px-3 py-1.5 rounded-full bg-base-300/90 backdrop-blur-sm shadow-md text-xs text-base-content/70">
            <span className="loading loading-spinner loading-xs"></span>
            <span>{statusText}</span>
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

      {/* Sign out confirmation dialog */}
      <SignOutDialog
        isOpen={isSignOutOpen}
        onClose={() => setIsSignOutOpen(false)}
        onConfirm={async () => {
          const supabase = createClient()
          await supabase.auth.signOut()
          router.push('/login')
        }}
      />

      {/* Welcome modal for first-time users */}
      <WelcomeModal />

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
