/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useHoverSignal } from '../useHoverSignal'

// Mock the vocabulary store
const mockRecordHover = vi.fn()
const mockRecordCorrection = vi.fn()
const mockScaffoldingCache = new Map<string, boolean>()
vi.mock('@/store/vocabularyStore', () => ({
  useVocabularyStore: {
    getState: () => ({
      recordHover: mockRecordHover,
      recordCorrection: mockRecordCorrection,
      scaffoldingCache: mockScaffoldingCache,
    }),
  },
}))

describe('useHoverSignal', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
    mockScaffoldingCache.clear()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('fires recordHover after 750ms mouseenter', () => {
    const { result } = renderHook(() => useHoverSignal('nl'))

    act(() => {
      result.current.onMouseEnter('boek')
    })

    expect(mockRecordHover).not.toHaveBeenCalled()

    act(() => {
      vi.advanceTimersByTime(750)
    })

    expect(mockRecordHover).toHaveBeenCalledWith('boek', 'nl', undefined, undefined)
  })

  it('clears timer on mouseleave (no signal for sub-750ms hover)', () => {
    const { result } = renderHook(() => useHoverSignal('nl'))

    act(() => {
      result.current.onMouseEnter('boek')
    })

    act(() => {
      vi.advanceTimersByTime(500) // only 500ms
      result.current.onMouseLeave()
    })

    act(() => {
      vi.advanceTimersByTime(500) // past original 750ms
    })

    expect(mockRecordHover).not.toHaveBeenCalled()
  })

  it('click suppression: clears timer on suppressHover', () => {
    const { result } = renderHook(() => useHoverSignal('nl'))

    act(() => {
      result.current.onMouseEnter('boek')
    })

    act(() => {
      vi.advanceTimersByTime(500)
      result.current.suppressHover() // click happened
    })

    act(() => {
      vi.advanceTimersByTime(500)
    })

    expect(mockRecordHover).not.toHaveBeenCalled()
  })

  it('one active timer at a time (second mouseenter clears first)', () => {
    const { result } = renderHook(() => useHoverSignal('nl'))

    act(() => {
      result.current.onMouseEnter('boek')
    })

    act(() => {
      vi.advanceTimersByTime(500)
      result.current.onMouseEnter('huis') // new word
    })

    act(() => {
      vi.advanceTimersByTime(750)
    })

    // Only 'huis' should fire, not 'boek'
    expect(mockRecordHover).toHaveBeenCalledTimes(1)
    expect(mockRecordHover).toHaveBeenCalledWith('huis', 'nl', undefined, undefined)
  })

  it('cleanup on unmount clears timer', () => {
    const { result, unmount } = renderHook(() => useHoverSignal('nl'))

    act(() => {
      result.current.onMouseEnter('boek')
    })

    unmount()

    act(() => {
      vi.advanceTimersByTime(1000)
    })

    expect(mockRecordHover).not.toHaveBeenCalled()
  })

  it('dedup: same word twice → only one signal per session', () => {
    const { result } = renderHook(() => useHoverSignal('nl'))

    // First hover on 'boek'
    act(() => {
      result.current.onMouseEnter('boek')
    })
    act(() => {
      vi.advanceTimersByTime(750)
    })
    expect(mockRecordHover).toHaveBeenCalledTimes(1)

    // Second hover on 'boek' in same session
    act(() => {
      result.current.onMouseLeave()
      result.current.onMouseEnter('boek')
    })
    act(() => {
      vi.advanceTimersByTime(750)
    })

    // Still only 1 call (deduped)
    expect(mockRecordHover).toHaveBeenCalledTimes(1)
  })

  it('different words both fire', () => {
    const { result } = renderHook(() => useHoverSignal('nl'))

    act(() => {
      result.current.onMouseEnter('boek')
    })
    act(() => {
      vi.advanceTimersByTime(750)
      result.current.onMouseLeave()
    })

    act(() => {
      result.current.onMouseEnter('huis')
    })
    act(() => {
      vi.advanceTimersByTime(750)
    })

    expect(mockRecordHover).toHaveBeenCalledTimes(2)
    expect(mockRecordHover).toHaveBeenCalledWith('boek', 'nl', undefined, undefined)
    expect(mockRecordHover).toHaveBeenCalledWith('huis', 'nl', undefined, undefined)
  })
})
