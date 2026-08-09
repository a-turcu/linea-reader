'use client'

import { useCallback, useRef, useState } from 'react'
import { translatePage } from '@/services/translationService'
import { storageService } from '@/lib/db'
import { calculatePages, getParagraphsForPage } from '@/lib/pagination'
import { calculateCostUsd } from '@/lib/pricing'
import type { Book, Paragraph } from '@/types/book'

export type JobStatus = 'running' | 'paused' | 'completed' | 'error' | 'verifying' | 'retrying'

export interface BookTranslationJob {
  bookId: string
  title: string
  totalPages: number
  completedPages: number
  pagesTranslated: number
  pagesAligned: number
  failedTranslations: number[]   // page indices that failed translation
  failedAlignments: number[]     // page indices that failed alignment
  status: JobStatus
  costUsd: number
  tokensUsed: { input: number; output: number }
  error?: string
}

const MAX_CONSECUTIVE_FAILURES = 3

export function useFullBookTranslation() {
  const [jobs, setJobs] = useState<Map<string, BookTranslationJob>>(new Map())
  // AbortControllers are non-serializable, keep them outside state
  const abortControllersRef = useRef<Map<string, AbortController>>(new Map())

  const updateJob = useCallback((bookId: string, updates: Partial<BookTranslationJob>) => {
    setJobs(prev => {
      const existing = prev.get(bookId)
      if (!existing) return prev
      const next = new Map(prev)
      next.set(bookId, { ...existing, ...updates })
      return next
    })
  }, [])

  /**
   * Verify book: scan all pages and return counts of translated/missing.
   */
  const verifyBook = useCallback(async (
    book: Book,
    paragraphs: Paragraph[],
    pages: ReturnType<typeof calculatePages>
  ): Promise<{ translated: number; missing: number }> => {
    let translated = 0
    let missing = 0

    for (let pageIdx = 0; pageIdx < pages.length; pageIdx++) {
      const range = getParagraphsForPage(pages, pageIdx)
      if (!range) continue

      const count = range.end - range.start
      const existing = await storageService.getTranslationsBatch(book.id, range.start, count)

      let pageTranslated = true

      for (let i = range.start; i < range.end; i++) {
        const para = paragraphs[i]
        // Skip non-translatable paragraphs (metadata, very short, etc.)
        if (!para) continue

        const t = existing.get(i)
        if (!t) {
          pageTranslated = false
        }
      }

      if (pageTranslated) translated++
      else missing++
    }

    return { translated, missing }
  }, [])

  /**
   * Main sequential translation loop for a book.
   */
  const runTranslationLoop = useCallback(async (
    book: Book,
    paragraphs: Paragraph[],
    pages: ReturnType<typeof calculatePages>,
    signal: AbortSignal
  ) => {
    let consecutiveFailures = 0
    let totalCostUsd = 0
    let totalInputTokens = 0
    let totalOutputTokens = 0

    for (let pageIdx = 0; pageIdx < pages.length; pageIdx++) {
      // Check abort signal
      if (signal.aborted) {
        updateJob(book.id, { status: 'paused' })
        return
      }

      const range = getParagraphsForPage(pages, pageIdx)
      if (!range) continue

      const count = range.end - range.start
      const existing = await storageService.getTranslationsBatch(book.id, range.start, count)

      // Check if already translated
      const allTranslated = Array.from({ length: count }, (_, i) => existing.get(range.start + i))
        .every(t => t !== undefined)

      if (allTranslated) {
        // Page is complete, skip it
        setJobs(prev => {
          const job = prev.get(book.id)
          if (!job) return prev
          const next = new Map(prev)
          next.set(book.id, {
            ...job,
            completedPages: job.completedPages + 1,
          })
          return next
        })
        continue
      }

      // Build paragraph list for this page
      const pageParagraphs = paragraphs
        .slice(range.start, range.end)
        .map(p => ({ index: p.index, text: p.originalText }))

      // --- Translation phase ---
      try {
        const result = await translatePage(
          pageParagraphs,
          book.sourceLanguage,
          book.targetLanguage,
          signal,
          { bookTitle: book.title, pageNumber: pageIdx },
          true // includeUsage
        )

        if (signal.aborted) {
          updateJob(book.id, { status: 'paused' })
          return
        }

        const translations = result.translations

        // Accumulate cost
        if (result.usage) {
          totalCostUsd += calculateCostUsd(result.usage)
          totalInputTokens += result.usage.promptTokens
          totalOutputTokens += result.usage.completionTokens
        }

        // Save translations to IndexedDB
        for (const [paraIndex, translation] of translations) {
          await storageService.saveTranslation(book.id, paraIndex, translation)
        }

        // Notify reader if it's open (so translations appear without navigation)
        window.dispatchEvent(new CustomEvent('background-translations-saved', {
          detail: { bookId: book.id },
        }))

        consecutiveFailures = 0

        setJobs(prev => {
          const job = prev.get(book.id)
          if (!job) return prev
          const next = new Map(prev)
          next.set(book.id, {
            ...job,
            pagesTranslated: job.pagesTranslated + 1,
            costUsd: totalCostUsd,
            tokensUsed: { input: totalInputTokens, output: totalOutputTokens },
          })
          return next
        })
      } catch (err) {
        if (signal.aborted) {
          updateJob(book.id, { status: 'paused' })
          return
        }

        console.error(`[FullBookTranslation] Translation failed for page ${pageIdx}:`, err)
        consecutiveFailures++

        setJobs(prev => {
          const job = prev.get(book.id)
          if (!job) return prev
          const next = new Map(prev)
          next.set(book.id, {
            ...job,
            failedTranslations: [...job.failedTranslations, pageIdx],
          })
          return next
        })

        if (consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
          updateJob(book.id, {
            status: 'error',
            error: `Translation stopped after ${MAX_CONSECUTIVE_FAILURES} consecutive failures.`,
          })
          return
        }

        continue
      }

      // Mark page as completed
      setJobs(prev => {
        const job = prev.get(book.id)
        if (!job) return prev
        const next = new Map(prev)
        next.set(book.id, {
          ...job,
          completedPages: job.completedPages + 1,
          costUsd: totalCostUsd,
          tokensUsed: { input: totalInputTokens, output: totalOutputTokens },
        })
        return next
      })
    }

    // All pages processed — run verification pass
    updateJob(book.id, { status: 'verifying' })

    try {
      const { translated, missing } = await verifyBook(book, paragraphs, pages)
      console.log(`[FullBookTranslation] Verification: ${translated} translated, ${missing} missing`)

      updateJob(book.id, {
        status: 'completed',
        pagesTranslated: translated,
      })
    } catch (err) {
      console.error('[FullBookTranslation] Verification failed:', err)
      updateJob(book.id, { status: 'completed' })
    }
  }, [updateJob, verifyBook])

  /**
   * Start translating a book. Each call runs independently (concurrent books supported).
   */
  const startTranslation = useCallback(async (book: Book) => {
    // Load book content
    if (!book.hash) {
      console.error('[FullBookTranslation] Book has no hash, cannot load content')
      return
    }

    const content = await storageService.getBookContentByHash(book.hash)
    if (!content) {
      console.error('[FullBookTranslation] Could not load book content for', book.id)
      return
    }

    const paragraphs = content.paragraphs
    const pages = calculatePages(paragraphs)

    // If there's an existing controller for this book, abort it first
    const existingController = abortControllersRef.current.get(book.id)
    if (existingController) {
      existingController.abort()
    }

    const controller = new AbortController()
    abortControllersRef.current.set(book.id, controller)

    // Initialize or reset job state — all counters reset (verification pass sets final values)
    setJobs(prev => {
      const next = new Map(prev)
      next.set(book.id, {
        bookId: book.id,
        title: book.title,
        totalPages: pages.length,
        completedPages: 0,
        pagesTranslated: 0,
        pagesAligned: 0,
        failedTranslations: [],
        failedAlignments: [],
        status: 'running',
        costUsd: 0,
        tokensUsed: { input: 0, output: 0 },
        error: undefined,
      })
      return next
    })

    // Run translation loop (fire and forget — runs concurrently)
    runTranslationLoop(book, paragraphs, pages, controller.signal).catch(err => {
      console.error('[FullBookTranslation] Unexpected error in translation loop:', err)
      updateJob(book.id, {
        status: 'error',
        error: err instanceof Error ? err.message : String(err),
      })
    })
  }, [runTranslationLoop, updateJob])

  /**
   * Re-run translation for a book (skips already-completed pages automatically).
   */
  const retryFailed = useCallback(async (book: Book) => {
    if (!book.hash) {
      console.error('[FullBookTranslation] Book has no hash, cannot retry')
      return
    }

    const content = await storageService.getBookContentByHash(book.hash)
    if (!content) {
      console.error('[FullBookTranslation] Could not load book content for retry:', book.id)
      return
    }

    const paragraphs = content.paragraphs
    const pages = calculatePages(paragraphs)

    // Abort any existing controller
    const existingController = abortControllersRef.current.get(book.id)
    if (existingController) {
      existingController.abort()
    }

    const controller = new AbortController()
    abortControllersRef.current.set(book.id, controller)

    setJobs(prev => {
      const next = new Map(prev)
      next.set(book.id, {
        bookId: book.id,
        title: book.title,
        totalPages: pages.length,
        completedPages: 0,
        pagesTranslated: 0,
        pagesAligned: 0,
        failedTranslations: [],
        failedAlignments: [],
        status: 'retrying',
        costUsd: 0,
        tokensUsed: { input: 0, output: 0 },
        error: undefined,
      })
      return next
    })

    runTranslationLoop(book, paragraphs, pages, controller.signal).catch(err => {
      console.error('[FullBookTranslation] Unexpected error in retry loop:', err)
      updateJob(book.id, {
        status: 'error',
        error: err instanceof Error ? err.message : String(err),
      })
    })
  }, [runTranslationLoop, updateJob])

  /**
   * Stop/pause translation for a book.
   */
  const stopTranslation = useCallback((bookId: string) => {
    const controller = abortControllersRef.current.get(bookId)
    if (controller) {
      controller.abort()
      abortControllersRef.current.delete(bookId)
    }
  }, [])

  /**
   * Remove a job from state.
   */
  const dismissJob = useCallback((bookId: string) => {
    // Also stop any running translation
    stopTranslation(bookId)
    setJobs(prev => {
      const next = new Map(prev)
      next.delete(bookId)
      return next
    })
  }, [stopTranslation])

  return {
    jobs,
    startTranslation,
    stopTranslation,
    retryFailed,
    dismissJob,
  }
}
