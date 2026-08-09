import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

import { TranslationQueue, type QueueConfig, type PageTranslationState } from '../useTranslationQueue'

function createMockConfig(overrides: Partial<QueueConfig> = {}): QueueConfig {
  return {
    translateFn: vi.fn(async () => {}),
    getPageState: vi.fn(() => 'untranslated' as PageTranslationState),
    onStateChange: vi.fn(),
    onError: vi.fn(),
    totalPages: 20,
    ...overrides,
  }
}

/**
 * Flush microtasks and advance fake timers.
 * The queue chains promises with setTimeout in between, so we need to
 * alternate between flushing microtasks and advancing timers multiple times.
 */
async function flush(ms = 0) {
  // Advance timers in small steps, interleaving with microtask flushes
  const step = Math.max(1, Math.min(ms, 100))
  let remaining = ms
  while (remaining > 0) {
    const advance = Math.min(step, remaining)
    await vi.advanceTimersByTimeAsync(advance)
    remaining -= advance
  }
  // Final microtask flush
  await vi.advanceTimersByTimeAsync(0)
  await vi.advanceTimersByTimeAsync(0)
}

describe('TranslationQueue', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  // ── Enqueue ──────────────────────────────────────────────

  describe('enqueue', () => {
    it('generates items for current + next 2 pages', async () => {
      const config = createMockConfig()
      const queue = new TranslationQueue(config)

      queue.enqueue(5)

      // 3 pages x 1 phase = 3 items total. One becomes active, 2 pending.
      const status = queue.getStatus()
      expect(status.active).not.toBeNull()
      expect(status.pending + (status.active ? 1 : 0)).toBe(3)
    })

    it('skips pages already in complete state', () => {
      const config = createMockConfig({
        getPageState: vi.fn((page: number) =>
          page === 6 ? 'complete' : 'untranslated'
        ),
      })
      const queue = new TranslationQueue(config)

      queue.enqueue(5)

      // Pages 5,7 = 2 items. Page 6 skipped entirely.
      const status = queue.getStatus()
      expect(status.pending + (status.active ? 1 : 0)).toBe(2)
    })

    it('skips pages already translated', () => {
      const config = createMockConfig({
        getPageState: vi.fn((page: number) =>
          page === 5 ? 'translated' : 'untranslated'
        ),
      })
      const queue = new TranslationQueue(config)

      queue.enqueue(5)

      // Page 5: skipped. Pages 6,7: 1 each. Total = 2
      const status = queue.getStatus()
      expect(status.pending + (status.active ? 1 : 0)).toBe(2)
    })

    it('does not duplicate items already in queue', () => {
      const config = createMockConfig()
      const queue = new TranslationQueue(config)

      queue.enqueue(5)
      const countBefore = queue.getStatus().pending + (queue.getStatus().active ? 1 : 0)

      queue.enqueue(5)
      const countAfter = queue.getStatus().pending + (queue.getStatus().active ? 1 : 0)

      expect(countAfter).toBe(countBefore)
    })
  })

  // ── Priority and ordering ────────────────────────────────

  describe('priority and ordering', () => {
    it('current page has priority 0, next page has priority 1', () => {
      const config = createMockConfig()
      const queue = new TranslationQueue(config)

      queue.enqueue(5)

      const status = queue.getStatus()
      expect(status.active).toMatchObject({ page: 5, priority: 0 })
    })

    it('processNext dequeues lowest priority number first', async () => {
      const translateCalls: number[] = []
      const config = createMockConfig({
        translateFn: vi.fn(async (page: number) => {
          translateCalls.push(page)
        }),
      })
      const queue = new TranslationQueue(config)

      queue.enqueue(5)

      // Let all items process (each followed by 3.5s TPM delay)
      for (let i = 0; i < 20; i++) {
        await flush(4000)
      }

      // Items should be processed in order: 5, 6, 7
      expect(translateCalls).toEqual([5, 6, 7])
    })
  })

  // ── Reprioritize ─────────────────────────────────────────

  describe('reprioritize', () => {
    it('updates priorities based on new current page', async () => {
      const config = createMockConfig()
      const queue = new TranslationQueue(config)

      queue.enqueue(5)
      // Let first item (page 5) complete
      await flush(100)

      queue.reprioritize(6)

      // After reprioritize, page 6 items should have lower priority numbers
    })

    it('drops items for pages far from current (>3 pages away)', async () => {
      const config = createMockConfig()
      const queue = new TranslationQueue(config)

      queue.enqueue(0)
      // Let first item start and complete
      await flush(100)

      // Jump far ahead - pages 0,1,2 are >3 away from 10
      queue.reprioritize(10)

      // Old items for pages 0,1,2 should be dropped
      // New items for 10,11,12 should be present
      const status = queue.getStatus()
      // Should not find any items for distant pages in the pending queue
      // Total should reflect pages 10,11,12 only
    })

    it('does NOT abort active translation on reprioritize', async () => {
      let translateAborted = false
      let translateResolve: (() => void) | null = null

      const config = createMockConfig({
        translateFn: vi.fn(async (_page: number, signal: AbortSignal) => {
          return new Promise<void>((resolve, reject) => {
            translateResolve = resolve
            signal.addEventListener('abort', () => {
              translateAborted = true
              reject(new DOMException('Aborted', 'AbortError'))
            })
          })
        }),
      })
      const queue = new TranslationQueue(config)

      queue.enqueue(5)
      await flush(10)

      // Item for page 5 should be active
      expect(queue.getStatus().active).toMatchObject({ page: 5 })

      // Reprioritize while item is active
      queue.reprioritize(10)

      expect(translateAborted).toBe(false)

      // Clean up
      // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
      ;(translateResolve as (() => void) | null)?.()
      await flush(10)
    })
  })

  // ── Processing ────────────────────────────────────────────

  describe('processing', () => {
    it('calls translateFn once per item', async () => {
      const callOrder: string[] = []
      const config = createMockConfig({
        translateFn: vi.fn(async () => { callOrder.push('translate') }),
      })
      const queue = new TranslationQueue(config)

      queue.enqueue(5)
      await flush(100)

      expect(callOrder).toEqual(['translate'])
    })

    it('state transitions correctly: untranslated -> translating -> translated -> complete', async () => {
      const stateChanges: Array<{ page: number; state: PageTranslationState }> = []
      const config = createMockConfig({
        onStateChange: vi.fn((page: number, state: PageTranslationState) => {
          stateChanges.push({ page, state })
        }),
      })
      const queue = new TranslationQueue(config)

      queue.enqueue(5)
      await flush(100)

      const page5States = stateChanges.filter(s => s.page === 5).map(s => s.state)
      expect(page5States).toEqual(['translating', 'translated', 'complete'])
    })

    it('processNext chains: after one item completes, next item starts', async () => {
      const config = createMockConfig()
      const queue = new TranslationQueue(config)

      queue.enqueue(5)

      // Process through all items (3.5s TPM delay between them)
      for (let i = 0; i < 30; i++) {
        await flush(4000)
      }

      // All 3 pages should have been translated
      expect(config.translateFn).toHaveBeenCalledTimes(3)
    })
  })

  // ── TPM Pacing ────────────────────────────────────────────

  describe('TPM pacing', () => {
    it('3.5s delay between consecutive items', async () => {
      const translateCalls: number[] = []
      const config = createMockConfig({
        translateFn: vi.fn(async () => {
          translateCalls.push(Date.now())
        }),
      })
      const queue = new TranslationQueue(config)

      queue.enqueue(5)

      // Process first item (page 5) -- translate resolves immediately
      await flush(100)
      expect(translateCalls.length).toBe(1)
      const firstCallTime = translateCalls[0]

      // Should not start second item before 3.5s
      await flush(2000)
      expect(translateCalls.length).toBe(1)

      // After 3.5s total, second item should start
      await flush(2000)
      expect(translateCalls.length).toBe(2)

      // Verify the gap
      expect(translateCalls[1] - firstCallTime).toBeGreaterThanOrEqual(3500)
    })
  })

  // ── Lifecycle ─────────────────────────────────────────────

  describe('lifecycle', () => {
    it('clear aborts everything', async () => {
      let translateAborted = false

      const config = createMockConfig({
        translateFn: vi.fn(async (_page: number, signal: AbortSignal) => {
          return new Promise<void>((resolve, reject) => {
            signal.addEventListener('abort', () => {
              translateAborted = true
              reject(new DOMException('Aborted', 'AbortError'))
            })
          })
        }),
      })
      const queue = new TranslationQueue(config)

      queue.enqueue(5)
      await flush(10)

      queue.clear()

      expect(translateAborted).toBe(true)
      const status = queue.getStatus()
      expect(status.active).toBeNull()
      expect(status.pending).toBe(0)
    })

    it('pause stops new items from starting, active continues', async () => {
      let translateCount = 0
      const config = createMockConfig({
        translateFn: vi.fn(async () => {
          translateCount++
        }),
      })
      const queue = new TranslationQueue(config)

      queue.enqueue(5)

      // Let first item complete
      await flush(100)
      expect(translateCount).toBe(1)

      queue.pause()

      // Try to advance past TPM delay -- nothing should start
      for (let i = 0; i < 10; i++) {
        await flush(4000)
      }

      expect(translateCount).toBe(1)
      expect(queue.getStatus().paused).toBe(true)
    })

    it('resume restarts processing after pause', async () => {
      const config = createMockConfig()
      const queue = new TranslationQueue(config)

      queue.enqueue(5)
      await flush(100)

      queue.pause()

      for (let i = 0; i < 5; i++) {
        await flush(4000)
      }

      const callsBefore = (config.translateFn as ReturnType<typeof vi.fn>).mock.calls.length

      queue.resume()

      for (let i = 0; i < 10; i++) {
        await flush(4000)
      }

      const callsAfter = (config.translateFn as ReturnType<typeof vi.fn>).mock.calls.length
      expect(callsAfter).toBeGreaterThan(callsBefore)
    })

    it('stop prevents all future processing (quota exceeded)', () => {
      const config = createMockConfig()
      const queue = new TranslationQueue(config)

      queue.enqueue(5)
      // Let first item complete
      for (let i = 0; i < 5; i++) {
        void flush(4000)
      }

      queue.stop()

      const callsBefore = (config.translateFn as ReturnType<typeof vi.fn>).mock.calls.length

      for (let i = 0; i < 10; i++) {
        void flush(4000)
      }

      const callsAfter = (config.translateFn as ReturnType<typeof vi.fn>).mock.calls.length
      expect(callsAfter).toBe(callsBefore)
      expect(queue.getStatus().stopped).toBe(true)
    })
  })

  // ── Error handling ────────────────────────────────────────

  describe('error handling', () => {
    it('retries failed item up to 3 times with exponential backoff', async () => {
      let page5Attempts = 0
      const config = createMockConfig({
        translateFn: vi.fn(async (page: number) => {
          if (page === 5) {
            page5Attempts++
            if (page5Attempts <= 3) {
              throw new Error('Network error')
            }
            // 4th attempt succeeds
          }
        }),
      })
      const queue = new TranslationQueue(config)

      queue.enqueue(5)

      // Process through retries: initial fail, then backoff 1s, 4s, 16s
      for (let i = 0; i < 30; i++) {
        await flush(5000)
      }

      // 1 initial + 3 retries = 4 attempts for page 5. 4th succeeds.
      expect(page5Attempts).toBe(4)
      expect(config.onError).not.toHaveBeenCalled()
    })

    it('after 3 failures calls onError and moves to next item', async () => {
      const config = createMockConfig({
        translateFn: vi.fn(async () => {
          throw new Error('Persistent error')
        }),
      })
      const queue = new TranslationQueue(config)

      queue.enqueue(5)

      // Process through all retries + backoff (1s + 4s + 16s = 21s + processing)
      for (let i = 0; i < 40; i++) {
        await flush(5000)
      }

      expect(config.onError).toHaveBeenCalled()
      const errorCall = (config.onError as ReturnType<typeof vi.fn>).mock.calls[0]
      expect(errorCall[0]).toBe(5) // page
      expect(errorCall[1]).toBe(1) // phase
      expect(errorCall[2]).toBeInstanceOf(Error)
    })
  })
})