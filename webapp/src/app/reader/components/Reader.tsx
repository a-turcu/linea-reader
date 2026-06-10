'use client';

import { useEffect, useCallback, useState, useMemo, useRef } from 'react';
import type { Book, Paragraph, TOCItem } from '@/types/book';
import type { ChainResponse } from '@/types/chain';
import type { GroupResponse } from '@/types/group';
import type { TOCMapping } from '@/lib/tocMapping';
import { useLibraryStore } from '@/store/libraryStore';
import { updateReadingProgress, getUserBook } from '@/lib/db/actions';
import { trackEvent } from '@/lib/analytics';
import { useVocabularyStore } from '@/store/vocabularyStore';

import ReaderHeader from './ReaderHeader';
import SidebarMenu from './SidebarMenu';
import PageView from './PageView';
import PageNavigation from './PageNavigation';
// import WordSummaryPanel from './WordSummaryPanel';
import { type ChainSelection, type Stage } from './ChainCard';
import { buildTokens, type ResolvedParagraph, type ResolvedSentence, type WordToken } from './TokenText';
import { useAutoHide } from '../hooks/useAutoHide';
import { useFullscreen } from '../hooks/useFullscreen';

const SAVE_PAGE_DEBOUNCE = 1000;

interface ReaderProps {
  bookId: string;
}

export default function Reader({ bookId }: ReaderProps) {
  const [book, setBook] = useState<Book | null>(null);
  const [pageParagraphs, setPageParagraphs] = useState<Paragraph[] | null>(null);
  const [totalPages, setTotalPages] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<'not_found' | 'content_unavailable' | null>(null);

  const [currentPage, setCurrentPage] = useState(0);

  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [toc, setToc] = useState<TOCItem[]>([]);
  const [tocMapping, setTocMapping] = useState<Map<number, TOCMapping>>(new Map());

  // const [isWordSummaryOpen, setIsWordSummaryOpen] = useState(false);

  // Group data (spaCy NLP) for current page
  const [groupingsByKey, setGroupingsByKey] = useState<Record<string, GroupResponse>>({});

  // Chain selection + results
  const [selection, setSelection] = useState<ChainSelection | null>(null);
  type ModelResult =
    | { state: 'loading' }
    | { state: 'ok'; response: ChainResponse }
    | { state: 'error'; message: string };
  type ResultsByKey = Record<string, Record<string, ModelResult>>;
  const [resultsByKey, setResultsByKey] = useState<ResultsByKey>({});
  const [hoveredGroup, setHoveredGroup] = useState<string | null>(null);

  // Auto-hide toolbars
  const { topVisible, bottomVisible, topBarProps, bottomBarProps } = useAutoHide();
  const { isFullscreen, toggleFullscreen } = useFullscreen();

  const savePageTimerRef = useRef<NodeJS.Timeout | null>(null);
  const currentPageRef = useRef(0);
  const sessionStartRef = useRef<number>(Date.now());
  const pagesViewedInSessionRef = useRef<Set<number>>(new Set());
  const fetchSeqRef = useRef(0);
  const inflightRef = useRef(new Set<string>());

  const CHAIN_MODEL = 'openai/gpt-oss-120b';

  // Fetch a page from the API
  const fetchPage = useCallback(async (hash: string, pageNum: number) => {
    const res = await fetch(`/api/books/content/${hash}?page=${pageNum}`)
    if (!res.ok) throw new Error(`Failed to fetch page ${pageNum}`)
    return res.json() as Promise<{
      paragraphs: Paragraph[]
      totalPages: number
      page: number
      toc?: TOCItem[]
      tocMapping?: TOCMapping[]
    }>
  }, [])

  // Load book data
  useEffect(() => {
    async function loadBook() {
      setIsLoading(true);
      setLoadError(null);
      try {
        const row = await getUserBook(bookId);
        if (!row) { setLoadError('not_found'); return; }

        const estimatedPages = Math.max(1, Math.ceil((row.paragraphCount ?? 0) / 12));
        const lastPage = row.lastPage ?? 0;
        const bookData: Book = {
          id: row.bookId, title: row.title ?? 'Untitled', author: row.author ?? undefined,
          sourceLanguage: row.language ?? 'nl', targetLanguage: row.targetLanguage ?? 'en',
          createdAt: row.addedAt?.getTime?.() ?? Date.now(), updatedAt: Date.now(),
          paragraphCount: row.paragraphCount ?? 0, lastPage, format: (row.format as 'epub' | 'txt') ?? 'txt',
          coverImageUrl: row.coverUrl ?? undefined, hash: row.hash ?? undefined,
          contentStartIndex: row.contentStartIndex ?? undefined,
          progress: estimatedPages > 1 ? Math.min(lastPage / (estimatedPages - 1), 1) : 0,
        };

        setBook(bookData);

        if (!bookData.hash) {
          setLoadError('content_unavailable');
          return;
        }

        const startPage = Math.max(0, Math.min(lastPage, estimatedPages - 1))
        const data = await fetchPage(bookData.hash, startPage + 1)

        setPageParagraphs(data.paragraphs);
        setTotalPages(data.totalPages);
        if (data.toc) setToc(data.toc);
        if (data.tocMapping) {
          setTocMapping(new Map(data.tocMapping.map(m => [m.tocId, m])));
        }
        setCurrentPage(startPage);
        currentPageRef.current = startPage;

        // Prefetch next page for instant advance
        if (startPage + 2 <= data.totalPages) {
          fetchPage(bookData.hash, startPage + 2).catch(() => {});
        }
      } catch (error) {
        console.error('Failed to load book:', error);
        setLoadError('content_unavailable');
      } finally {
        setIsLoading(false);
      }
    }
    loadBook();
  }, [bookId, fetchPage]);

  // Fetch group data for current page sentences
  useEffect(() => {
    if (!pageParagraphs || !book || totalPages === 0) return;

    // Collect all sentence texts with their keys
    const entries: { key: string; text: string }[] = [];
    for (let pi = 0; pi < pageParagraphs.length; pi++) {
      const para = pageParagraphs[pi];
      if (!para) continue;
      const sentenceTexts = para.originalText.match(/[^.!?\n]+[.!?]*\s*/g) || [para.originalText];
      sentenceTexts.forEach((text, si) => {
        entries.push({ key: `${pi}:${si}`, text: text.trim() });
      });
    }

    if (entries.length === 0) return;

    const sourceLanguage = book.sourceLanguage;
    let cancelled = false;

    async function fetchBatch() {
      try {
        const res = await fetch('/api/group/batch', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ lang: sourceLanguage, texts: entries.map(e => e.text) }),
        });
        if (!res.ok) throw new Error(`Batch returned ${res.status}`);
        const { results } = await res.json() as { results: (GroupResponse | null)[] };
        if (cancelled) return;
        const groupings: Record<string, GroupResponse> = {};
        for (let i = 0; i < entries.length; i++) {
          if (results[i]) groupings[entries[i].key] = results[i]!;
        }
        setGroupingsByKey(prev => ({ ...prev, ...groupings }));
      } catch {
        // Fall back to individual requests with concurrency limit
        if (cancelled) return;
        const CONCURRENCY = 6;
        let cursor = 0;

        async function processBatch() {
          const chunk = entries.slice(cursor, cursor + CONCURRENCY);
          cursor += CONCURRENCY;
          if (chunk.length === 0 || cancelled) return;

          await Promise.allSettled(
            chunk.map(async ({ key, text }) => {
              try {
                const res = await fetch('/api/group', {
                  method: 'POST',
                  headers: { 'content-type': 'application/json' },
                  body: JSON.stringify({ lang: sourceLanguage, text }),
                });
                if (!res.ok) return;
                const data = await res.json() as GroupResponse;
                if (!cancelled) {
                  setGroupingsByKey(prev => ({ ...prev, [key]: data }));
                }
              } catch {
                // degraded gracefully
              }
            }),
          );

          return processBatch();
        }

        await processBatch();
      }
    }

    fetchBatch();

    return () => {
      cancelled = true;
      setGroupingsByKey({});
      setSelection(null);
      setResultsByKey({});
    };
  }, [currentPage, pageParagraphs, book, totalPages]);

  // Build resolved paragraphs (tokens) from content + group data
  const resolvedParagraphs = useMemo<(ResolvedParagraph | null)[]>(() => {
    if (!pageParagraphs || !book || totalPages === 0) return [];

    return pageParagraphs.map((para, localPi) => {
      const sentenceTexts = para.originalText.match(/[^.!?\n]+[.!?]*\s*/g) || [para.originalText];
      const sentences: ResolvedSentence[] = [];

      for (let si = 0; si < sentenceTexts.length; si++) {
        const key = `${localPi}:${si}`;
        const grouping = groupingsByKey[key];
        if (!grouping) return null;
        sentences.push({
          tokens: buildTokens(sentenceTexts[si].trim(), grouping, key),
          originalIndex: si,
        });
      }
      return sentences;
    });
  }, [pageParagraphs, book, totalPages, groupingsByKey]);

  // Fetch chain data on word click
  useEffect(() => {
    if (!selection || !book) return;
    const { cacheKey, tokenPos } = selection;
    if (resultsByKey[cacheKey] || inflightRef.current.has(cacheKey)) return;
    inflightRef.current.add(cacheKey);

    const SKIP_POS = new Set(['NUM', 'PROPN']);
    if (tokenPos && SKIP_POS.has(tokenPos)) {
      const skipped: ChainResponse = {
        lemma: selection.surface, pos: tokenPos,
        definition: '', example: '', clozeEn: '', l1: '',
        usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0, model: 'skipped' },
        costUsd: 0, latencyMs: 0, violations: [], retried: false,
      };
      setResultsByKey(prev => ({
        ...prev,
        [cacheKey]: { [CHAIN_MODEL]: { state: 'ok' as const, response: skipped } },
      }));
      return;
    }

    let sentence = '';
    if (pageParagraphs && totalPages > 0) {
      const para = pageParagraphs[selection.paragraphIndex];
      if (para) {
        const sTexts = para.originalText.match(/[^.!?\n]+[.!?]*\s*/g) || [para.originalText];
        sentence = sTexts[selection.sentenceIndex]?.trim() || '';
      }
    }

    setResultsByKey(prev => ({
      ...prev,
      [cacheKey]: { [CHAIN_MODEL]: { state: 'loading' } },
    }));

    fetch('/api/chain', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        word: selection.lemma,
        sentence,
        sourceLang: book.sourceLanguage,
        construction: selection.surface,
        model: CHAIN_MODEL,
      }),
    })
      .then(async r => {
        if (!r.ok) throw new Error(`HTTP ${r.status}: ${await r.text()}`);
        return r.json() as Promise<ChainResponse>;
      })
      .then(response => {
        inflightRef.current.delete(cacheKey);
        setResultsByKey(prev => ({
          ...prev,
          [cacheKey]: { ...prev[cacheKey], [CHAIN_MODEL]: { state: 'ok', response } },
        }));
        const vocabStore = useVocabularyStore.getState();
        vocabStore.recordLookup(
          selection.surface,
          book.sourceLanguage,
          selection.lemma,
          sentence,
          response.l1,
        );
      })
      .catch(err => {
        inflightRef.current.delete(cacheKey);
        setResultsByKey(prev => ({
          ...prev,
          [cacheKey]: {
            ...prev[cacheKey],
            [CHAIN_MODEL]: {
              state: 'error',
              message: err instanceof Error ? err.message : String(err),
            },
          },
        }));
      });
  }, [selection, resultsByKey, pageParagraphs, totalPages, currentPage, book]);

  const handleWordClick = useCallback((token: WordToken, paragraphIndex: number, sentenceIndex: number) => {
    const isGroup = !!token.groupKey;
    const surface = isGroup ? token.groupSurface! : token.text;
    const lemma = isGroup ? token.groupLemma! : token.text.toLowerCase();
    const cacheKey = isGroup
      ? `g:${lemma}:${surface.toLowerCase()}`
      : `w:${surface.toLowerCase()}`;

    let tense: string | undefined;
    let modal: string | undefined;
    let reflexive: boolean | undefined;
    let groupType: string | undefined;

    if (token.tokenPos?.startsWith('V')) {
      if (token.tokenVerbForm === 'Part') tense = 'voltooid deelwoord';
      else if (token.tokenTense === 'Pres') tense = 'onvoltooid tegenwoordige tijd';
      else if (token.tokenTense === 'Past') tense = 'onvoltooid verleden tijd';
    }

    setSelection({
      cacheKey, surface, head: isGroup ? token.groupHead : undefined,
      lemma, paragraphIndex, sentenceIndex,
      groupKey: token.groupKey,
      wordIndex: isGroup ? undefined : token.wordIndex,
      stage: 1 as Stage, tense, modal, reflexive, groupType,
      tokenPos: token.tokenPos,
    });
  }, []);

  const advance = useCallback(() =>
    setSelection(s => s ? { ...s, stage: Math.min(s.stage + 1, 3) as Stage } : s),
  []);
  const prevStage = useCallback((target?: 1 | 2) =>
    setSelection(s => s ? {
      ...s,
      stage: target ?? (s.stage === 3 ? 1 : Math.max(s.stage - 1, 1)) as Stage,
    } : s),
  []);
  const close = useCallback(() => setSelection(null), []);

  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      const target = e.target as HTMLElement;
      if (target.closest('[data-popover]')) return;
      if (target.closest('[data-word]')) return;
      setSelection(null);
    }
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const savePageProgress = useCallback((newPage: number) => {
    if (savePageTimerRef.current) clearTimeout(savePageTimerRef.current);
    savePageTimerRef.current = setTimeout(() => {
      const progress = totalPages > 1 ? newPage / (totalPages - 1) : 0;
      useLibraryStore.getState().updateBook(bookId, { progress, lastPage: newPage });
      updateReadingProgress(bookId, newPage).catch(err =>
        console.error('Failed to sync reading progress:', err)
      );
    }, SAVE_PAGE_DEBOUNCE);
  }, [totalPages, bookId]);

  const handlePageChange = useCallback((newPage: number) => {
    if (newPage < 0 || newPage >= totalPages) return;
    setCurrentPage(newPage);
    currentPageRef.current = newPage;
    savePageProgress(newPage);
    if (book?.hash) {
      const seq = ++fetchSeqRef.current;
      fetchPage(book.hash, newPage + 1).then(data => {
        if (seq !== fetchSeqRef.current) return; // stale response
        setPageParagraphs(data.paragraphs);
        if (data.toc) setToc(data.toc);
        if (data.tocMapping) {
          setTocMapping(new Map(data.tocMapping.map(m => [m.tocId, m])));
        }
        // Prefetch next page for instant advance
        if (newPage + 2 <= totalPages) {
          fetchPage(book.hash!, newPage + 2).catch(() => {});
        }
      }).catch(() => {});
    }
  }, [totalPages, savePageProgress, book?.hash, fetchPage]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const isInputFocused = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable;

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
        handlePageChange(totalPages - 1);
      }

      if (isInputFocused) return;
      if (e.key === 'm' || e.key === 'M') {
        setIsSidebarOpen(prev => !prev);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [currentPage, totalPages, handlePageChange]);

  useEffect(() => {
    sessionStartRef.current = Date.now();
    trackEvent('reading_session_started', { bookId });
    return () => {
      const durationMs = Date.now() - sessionStartRef.current;
      trackEvent('reading_session_ended', { bookId, durationMs, pagesRead: pagesViewedInSessionRef.current.size });
    };
  }, [bookId]);

  // const newWordsCount = useVocabularyStore(s => s.lookedUpThisSession.size);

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
        <button className="btn btn-sm" onClick={() => window.location.assign('/library')}>Back to library</button>
      </div>
    );
  }

  if (loadError === 'content_unavailable' || !pageParagraphs) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 px-6 text-center">
        <p className="text-error">Book content unavailable</p>
        <button className="btn btn-sm" onClick={() => window.location.assign('/library')}>Back to library</button>
      </div>
    );
  }

  return (
    <div className="h-screen relative bg-base-100">
      <SidebarMenu
        book={book!}
        toc={toc}
        tocMapping={tocMapping}
        currentPage={currentPage}
        isOpen={isSidebarOpen}
        onClose={() => setIsSidebarOpen(false)}
        onNavigate={handlePageChange}
      />

      <ReaderHeader
        title={book!.title}
        visible={topVisible}
        barProps={topBarProps}
        isFullscreen={isFullscreen}
        onToggleFullscreen={toggleFullscreen}
        onToggleSidebar={() => setIsSidebarOpen(prev => !prev)}
      />

      <main className="absolute inset-0 pl-8 pr-0 pt-14 pb-14 overflow-y-auto overflow-x-hidden">
        <div className="max-w-6xl mx-auto pr-8">
          <PageView
            key={currentPage}
            resolvedParagraphs={resolvedParagraphs}
            paragraphs={pageParagraphs ?? []}
            selection={selection}
            resultsByKey={resultsByKey}
            hoveredGroup={hoveredGroup}
            setHoveredGroup={setHoveredGroup}
            onWordClick={handleWordClick}
            onAdvance={advance}
            onPrevStage={prevStage}
            onClose={close}
          />
        </div>
      </main>

      <PageNavigation
        currentPage={currentPage}
        pageCount={totalPages}
        onPageChange={handlePageChange}
        disabled={false}
        visible={bottomVisible}
        barProps={bottomBarProps}
        // newWordsCount={newWordsCount}
        // onNewWordsClick={() => setIsWordSummaryOpen(true)}
      />

      {/* <WordSummaryPanel
        isOpen={isWordSummaryOpen}
        onClose={() => setIsWordSummaryOpen(false)}
      /> */}
    </div>
  );
}
