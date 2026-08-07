import { useRef, useEffect, useState } from 'react'
import { IDIOM_DETECTION_ENABLED } from '@/lib/featureFlags'

// ── Types ───────────────────────────────────────────────────

export type PageTranslationState =
  | 'untranslated'
  | 'translating'
  | 'translated'
  | 'aligning'
  | 'wordAligned'
  | 'enriching'
  | 'complete'
  | 'partial'

export interface QueueItem {
  page: number
  phase: 1 | 2
  priority: number
}

export interface QueueConfig {
  translateFn: (page: number, signal: AbortSignal) => Promise<void>
  alignFn: (page: number, signal: AbortSignal) => Promise<void>
  enrichFn: (page: number, signal: AbortSignal) => Promise<void>
  getPageState: (page: number) => PageTranslationState
  onStateChange: (page: number, state: PageTranslationState) => void
  onError: (page: number, phase: number, error: Error) => void
  totalPages: number
}

export interface QueueStatus {
  active: QueueItem | null
  pending: number
  paused: boolean
  stopped: boolean
}

// ── Constants ───────────────────────────────────────────────

const TPM_DELAY_MS = 3500
const MAX_RETRIES = 3
const BACKOFF_BASE_MS = 1000
const BACKOFF_MULTIPLIER = 4
const LOOKAHEAD = 2
const DROP_DISTANCE = 3

// ── TranslationQueue class ──────────────────────────────────

export class TranslationQueue {
  private config: QueueConfig
  private items: QueueItem[] = []
  private active: QueueItem | null = null
  private activeAbortController: AbortController | null = null
  private _paused = false
  private _stopped = false
  private _processing = false
  private lastPhase1CompletedAt = 0
  private pendingTimer: ReturnType<typeof setTimeout> | null = null

  constructor(config: QueueConfig) {
    this.config = config
  }

  // ── Public API ──────────────────────────────────────────

  enqueue(currentPage: number): void {
    const pages = this.getPagesForCurrent(currentPage)

    for (const page of pages) {
      const state = this.config.getPageState(page)

      if (state === 'complete') continue

      const distance = Math.abs(page - currentPage)

      // Phase 1: translate + align (skip if already wordAligned or translated)
      if (state !== 'wordAligned' && state !== 'translated') {
        this.addItem({ page, phase: 1, priority: distance })
      }

      // Phase 2: enrich (idiom detection) — disabled in beta via feature flag
      if (IDIOM_DETECTION_ENABLED) {
        this.addItem({ page, phase: 2, priority: distance + 50 })
      }
    }

    this.kick()
  }

  reprioritize(newCurrentPage: number): void {
    // Drop items far from current page
    this.items = this.items.filter(
      item => Math.abs(item.page - newCurrentPage) <= DROP_DISTANCE
    )

    // Recalculate priorities for remaining items
    for (const item of this.items) {
      const distance = Math.abs(item.page - newCurrentPage)
      item.priority = item.phase === 1 ? distance : distance + 50
    }

    // Add new items for pages near new current
    const pages = this.getPagesForCurrent(newCurrentPage)
    for (const page of pages) {
      const state = this.config.getPageState(page)
      if (state === 'complete') continue

      const distance = Math.abs(page - newCurrentPage)

      if (state !== 'wordAligned' && state !== 'translated') {
        this.addItem({ page, phase: 1, priority: distance })
      }
      if (IDIOM_DETECTION_ENABLED) {
        this.addItem({ page, phase: 2, priority: distance + 50 })
      }
    }

    // Abort active Phase 2 if higher-priority Phase 1 is waiting
    if (this.active && this.active.phase === 2) {
      const hasHigherPriority = this.items.some(
        item => item.phase === 1 && item.priority < this.active!.priority
      )
      if (hasHigherPriority) {
        this.abortActive(true)
      }
    }

    this.kick()
  }

  clear(): void {
    if (this.pendingTimer) {
      clearTimeout(this.pendingTimer)
      this.pendingTimer = null
    }
    this.abortActive(false)
    this.items = []
    this._processing = false
  }

  pause(): void {
    this._paused = true
  }

  resume(): void {
    this._paused = false
    this.kick()
  }

  stop(): void {
    this._stopped = true
  }

  getStatus(): QueueStatus {
    return {
      active: this.active,
      pending: this.items.length,
      paused: this._paused,
      stopped: this._stopped,
    }
  }

  // ── Private ─────────────────────────────────────────────

  private getPagesForCurrent(currentPage: number): number[] {
    const pages: number[] = []
    for (let i = 0; i <= LOOKAHEAD; i++) {
      const page = currentPage + i
      if (page < this.config.totalPages) {
        pages.push(page)
      }
    }
    return pages
  }

  private addItem(item: QueueItem): void {
    const isDuplicate =
      this.items.some(i => i.page === item.page && i.phase === item.phase) ||
      (this.active?.page === item.page && this.active?.phase === item.phase)

    if (!isDuplicate) {
      this.items.push(item)
    }
  }

  /** Trigger processing if idle */
  private kick(): void {
    if (this._processing || this._paused || this._stopped || this.active) return
    if (this.items.length === 0) return

    this.processNext()
  }

  private processNext(): void {
    if (this._paused || this._stopped || this.items.length === 0) {
      this._processing = false
      return
    }

    this._processing = true

    // Sort by priority and pick next
    this.items.sort((a, b) => a.priority - b.priority)
    const item = this.items.shift()!

    // TPM pacing: delay between consecutive Phase 1 items
    const needsDelay = item.phase === 1 && this.lastPhase1CompletedAt > 0
    const elapsed = Date.now() - this.lastPhase1CompletedAt
    const remaining = needsDelay ? Math.max(0, TPM_DELAY_MS - elapsed) : 0

    if (remaining > 0) {
      this.pendingTimer = setTimeout(() => {
        this.pendingTimer = null
        if (this._paused || this._stopped) {
          this.items.unshift(item)
          this._processing = false
          return
        }
        this.startItem(item)
      }, remaining)
    } else {
      this.startItem(item)
    }
  }

  private startItem(item: QueueItem): void {
    this.active = item
    this.activeAbortController = new AbortController()
    const signal = this.activeAbortController.signal

    this.executeWithRetry(item, signal)
      .then(() => {
        this.onItemDone(item)
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === 'AbortError') {
          // Intentionally aborted
        }
        // Error already handled in executeWithRetry
        this.onItemDone(item)
      })
  }

  private onItemDone(item: QueueItem): void {
    if (this.active === item) {
      this.active = null
      this.activeAbortController = null
    }
    this._processing = false
    this.kick()
  }

  private async executeWithRetry(item: QueueItem, signal: AbortSignal): Promise<void> {
    let lastError: Error | null = null

    // Initial attempt
    try {
      await this.executeItem(item, signal)
      return
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err
      lastError = err as Error
    }

    // Retries with exponential backoff
    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
      const delay = BACKOFF_BASE_MS * Math.pow(BACKOFF_MULTIPLIER, attempt - 1)
      await this.delay(delay)

      if (this._stopped || signal.aborted) return

      try {
        await this.executeItem(item, signal)
        return
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') throw err
        lastError = err as Error
      }
    }

    // All retries exhausted
    if (lastError) {
      this.config.onError(item.page, item.phase, lastError)
    }
  }

  private async executeItem(item: QueueItem, signal: AbortSignal): Promise<void> {
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError')

    if (item.phase === 1) {
      this.config.onStateChange(item.page, 'translating')
      await this.config.translateFn(item.page, signal)
      if (signal.aborted) throw new DOMException('Aborted', 'AbortError')

      this.config.onStateChange(item.page, 'translated')

      this.config.onStateChange(item.page, 'aligning')
      await this.config.alignFn(item.page, signal)
      if (signal.aborted) throw new DOMException('Aborted', 'AbortError')

      this.config.onStateChange(item.page, 'wordAligned')
      this.lastPhase1CompletedAt = Date.now()

      // When idiom detection is disabled, phase 1 is the terminal phase.
      if (!IDIOM_DETECTION_ENABLED) {
        this.config.onStateChange(item.page, 'complete')
      }
    } else {
      this.config.onStateChange(item.page, 'enriching')
      await this.config.enrichFn(item.page, signal)
      if (signal.aborted) throw new DOMException('Aborted', 'AbortError')

      this.config.onStateChange(item.page, 'complete')
    }
  }

  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms))
  }

  private abortActive(requeue: boolean): void {
    if (!this.active || !this.activeAbortController) return

    const item = this.active
    this.activeAbortController.abort()
    this.active = null
    this.activeAbortController = null

    if (requeue) {
      item.priority = Math.abs(item.page) + 50
      this.items.push(item)
    }
  }
}

// ── React Hook ──────────────────────────────────────────────

export function useTranslationQueue(params: {
  bookId: string
  currentPage: number
  totalPages: number
  enabled: boolean // false until initial cloud sync completes
  getPageState: (page: number) => PageTranslationState
  translatePage: (page: number, signal: AbortSignal) => Promise<void>
  alignPage: (page: number, signal: AbortSignal) => Promise<void>
  enrichPage: (page: number, signal: AbortSignal) => Promise<void>
  onStateChange: (page: number, state: PageTranslationState) => void
  onError: (page: number, phase: number, error: Error) => void
  onQuotaExceeded: () => void
}): {
  queueStatus: QueueStatus
} {
  const queueRef = useRef<TranslationQueue | null>(null)
  const [queueStatus, setQueueStatus] = useState<QueueStatus>({
    active: null,
    pending: 0,
    paused: false,
    stopped: false,
  })

  // Keep refs for callbacks to avoid stale closures
  const translatePageRef = useRef(params.translatePage)
  const alignPageRef = useRef(params.alignPage)
  const enrichPageRef = useRef(params.enrichPage)
  const getPageStateRef = useRef(params.getPageState)
  const onStateChangeRef = useRef(params.onStateChange)
  const onErrorRef = useRef(params.onError)
  const onQuotaExceededRef = useRef(params.onQuotaExceeded)

  // Refresh refs after render so queue callbacks always see latest handlers
  useEffect(() => {
    translatePageRef.current = params.translatePage
    alignPageRef.current = params.alignPage
    enrichPageRef.current = params.enrichPage
    getPageStateRef.current = params.getPageState
    onStateChangeRef.current = params.onStateChange
    onErrorRef.current = params.onError
    onQuotaExceededRef.current = params.onQuotaExceeded
  }, [params.translatePage, params.alignPage, params.enrichPage, params.getPageState, params.onStateChange, params.onError, params.onQuotaExceeded])

  // Initialize queue on book change
  useEffect(() => {
    const queue = new TranslationQueue({
      translateFn: (page, signal) => translatePageRef.current(page, signal),
      alignFn: (page, signal) => alignPageRef.current(page, signal),
      enrichFn: (page, signal) => enrichPageRef.current(page, signal),
      getPageState: (page) => getPageStateRef.current(page),
      onStateChange: (page, state) => {
        onStateChangeRef.current(page, state)
        setQueueStatus(queue.getStatus())
      },
      onError: (page, phase, error) => onErrorRef.current(page, phase, error),
      totalPages: params.totalPages,
    })
    queueRef.current = queue

    return () => {
      queue.clear()
      queueRef.current = null
    }
  }, [params.bookId, params.totalPages])

  // Debounced page change -> reprioritize (only when enabled, i.e. sync complete)
  useEffect(() => {
    const queue = queueRef.current
    if (!queue || !params.enabled) return

    const timer = setTimeout(() => {
      queue.reprioritize(params.currentPage)
      queue.enqueue(params.currentPage)
      setQueueStatus(queue.getStatus())
    }, 1000)

    return () => clearTimeout(timer)
  }, [params.currentPage, params.enabled])

  // Visibility change -> pause/resume
  useEffect(() => {
    const handleVisibilityChange = () => {
      const queue = queueRef.current
      if (!queue) return

      if (document.hidden) {
        queue.pause()
      } else {
        queue.resume()
      }
      setQueueStatus(queue.getStatus())
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange)
  }, [])

  return { queueStatus }
}
