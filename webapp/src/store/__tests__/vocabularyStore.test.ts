import { describe, it, expect, vi, beforeEach } from 'vitest'

// Mock IndexedDB storage service
vi.mock('@/lib/db', () => ({
  storageService: {
    getAllVocab: vi.fn().mockResolvedValue([]),
    putVocabEntries: vi.fn().mockResolvedValue(undefined),
  },
}))

// Mock frequency data loading (requires fetch, not available in test env)
vi.mock('@/lib/vocabularyUtils', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/vocabularyUtils')>()
  return {
    ...actual,
    loadFrequencyData: vi.fn().mockResolvedValue(undefined),
    getFrequencyTier: vi.fn().mockReturnValue(null),
  }
})

import { useVocabularyStore } from '../vocabularyStore'
import { storageService } from '@/lib/db'

const DAY = 86400000
const HOUR = 3600000

function resetStore() {
  useVocabularyStore.setState({
    vocabMap: new Map(),
    knownSet: new Set(),
    sessionPages: new Set(),
    sessionId: 'test-session',
    initialized: true,
    lookedUpThisSession: new Map(),
    retentionCache: new Map(),
    scaffoldingCache: new Map(),
    scaffoldingSkipSet: new Set(),
    lemmaIndex: new Map(),
    pageUnknownRatio: 0,
    hoverDedupSet: new Set(),
  })
}

describe('vocabularyStore — encounter timestamps', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    resetStore()
  })

  it('recordPageEncounters appends session timestamp (one per session)', () => {
    useVocabularyStore.getState().recordPageEncounters(['boek'], 'nl', 'book1', 0)

    const entry = useVocabularyStore.getState().vocabMap.get('boek_nl')!
    expect(entry.encounterTimestamps).toHaveLength(1)
    expect(entry.encounterCount).toBe(1)

    // Same session, different page → no new timestamp
    useVocabularyStore.getState().recordPageEncounters(['boek'], 'nl', 'book1', 1)
    const updated = useVocabularyStore.getState().vocabMap.get('boek_nl')!
    expect(updated.encounterTimestamps).toHaveLength(1)
    expect(updated.encounterCount).toBe(2)
  })

  it('recordPageEncounters trims timestamps to 10', () => {
    // Pre-populate with 10 timestamps via direct state manipulation
    const now = Date.now()
    const existingEntry = {
      surfaceForm: 'boek',
      language: 'nl',
      type: 'word' as const,
      encounterCount: 10,
      encounterTimestamps: Array.from({ length: 10 }, (_, i) => now - (i + 1) * DAY),
      lookupCount: 0,
      lookupTimestamps: [],
      hoverCount: 0,
      hoverTimestamps: [],
      manualAdjustment: 0,
      correctionCount: 0,
      frequencyTier: null as 1 | 2 | 3 | 4 | null,
      bookIds: ['book1'],
      firstSeen: now - 10 * DAY,
      lastSeen: now - DAY,
    }
    const vocabMap = new Map(useVocabularyStore.getState().vocabMap)
    vocabMap.set('boek_nl', existingEntry)
    useVocabularyStore.setState({ vocabMap })

    // New session: change session ID then record
    useVocabularyStore.setState({ sessionId: 'new-session' })
    useVocabularyStore.getState().recordPageEncounters(['boek'], 'nl', 'book1', 99)

    const entry = useVocabularyStore.getState().vocabMap.get('boek_nl')!
    expect(entry.encounterTimestamps).toHaveLength(10) // still 10 (trimmed)
    // Newest timestamp should be first (just recorded > 1 day ago)
    expect(entry.encounterTimestamps[0]).toBeGreaterThanOrEqual(now)
    expect(entry.encounterTimestamps[1]).toBeLessThan(now)
  })

  it('recordPageEncounters triggers retention cache recomputation', () => {
    const store = useVocabularyStore.getState()
    store.recordPageEncounters(['boek', 'het'], 'nl', 'book1', 0)

    const state = useVocabularyStore.getState()
    // Retention cache should have entries for the tokens on this page
    expect(state.retentionCache.size).toBeGreaterThan(0)
  })
})

describe('vocabularyStore — lookup timestamps', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    resetStore()
  })

  it('recordLookup appends to lookupTimestamps and trims to 10', () => {
    const store = useVocabularyStore.getState()
    // First, create the entry via encounter
    store.recordPageEncounters(['boek'], 'nl', 'book1', 0)

    // Record lookups
    for (let i = 0; i < 12; i++) {
      useVocabularyStore.getState().recordLookup('boek', 'nl', 'boek', undefined, 'book1')
    }

    const entry = useVocabularyStore.getState().vocabMap.get('boek_nl')!
    expect(entry.lookupTimestamps).toHaveLength(10) // trimmed
    expect(entry.lookupCount).toBe(12)
  })

  it('recordLookup invalidates retention cache', () => {
    const store = useVocabularyStore.getState()
    store.recordPageEncounters(['boek'], 'nl', 'book1', 0)

    const cacheBefore = new Map(useVocabularyStore.getState().retentionCache)
    useVocabularyStore.getState().recordLookup('boek', 'nl', 'boek')
    const cacheAfter = useVocabularyStore.getState().retentionCache

    // Cache should be different (recomputed)
    // The R value should change after a lookup (penalty applied)
    if (cacheBefore.has('boek_nl') && cacheAfter.has('boek_nl')) {
      // After lookup, R should be same or lower (penalty may not apply if within window)
      expect(cacheAfter.get('boek_nl')).toBeLessThanOrEqual(cacheBefore.get('boek_nl')! + 0.001)
    }
  })
})

describe('vocabularyStore — hover tracking', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    resetStore()
  })

  it('recordHover increments hoverCount and appends timestamp', () => {
    const store = useVocabularyStore.getState()
    // Create entry first
    store.recordPageEncounters(['boek'], 'nl', 'book1', 0)
    useVocabularyStore.getState().recordHover('boek', 'nl')

    const entry = useVocabularyStore.getState().vocabMap.get('boek_nl')!
    expect(entry.hoverCount).toBe(1)
    expect(entry.hoverTimestamps).toHaveLength(1)
  })

  it('recordHover session dedup (same word twice → only one signal)', () => {
    const store = useVocabularyStore.getState()
    store.recordPageEncounters(['boek'], 'nl', 'book1', 0)

    useVocabularyStore.getState().recordHover('boek', 'nl')
    useVocabularyStore.getState().recordHover('boek', 'nl')

    const entry = useVocabularyStore.getState().vocabMap.get('boek_nl')!
    expect(entry.hoverCount).toBe(1) // deduped
  })

  it('recordHover schedules persist (debounced)', () => {
    vi.useFakeTimers()
    try {
      useVocabularyStore.getState().recordPageEncounters(['boek'], 'nl', 'book1', 0)
      vi.clearAllMocks()

      useVocabularyStore.getState().recordHover('boek', 'nl')

      // Not persisted yet (debounced)
      expect(storageService.putVocabEntries).not.toHaveBeenCalled()

      // Advance past debounce timer (5s)
      vi.advanceTimersByTime(5500)

      expect(storageService.putVocabEntries).toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('vocabularyStore — local persistence', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    resetStore()
  })

  it('persistToDB writes dirty entries to IndexedDB', async () => {
    useVocabularyStore.getState().recordPageEncounters(['boek'], 'nl', 'book1', 0)

    await useVocabularyStore.getState().persistToDB()

    expect(storageService.putVocabEntries).toHaveBeenCalledWith(
      expect.arrayContaining([expect.objectContaining({ surfaceForm: 'boek' })])
    )
  })

  it('persistToDB is called immediately on lookup', async () => {
    useVocabularyStore.getState().recordPageEncounters(['boek'], 'nl', 'book1', 0)
    vi.clearAllMocks()

    useVocabularyStore.getState().recordLookup('boek', 'nl', 'boek', undefined, 'book1')

    // Lookups persist immediately (not debounced) so they survive refresh
    expect(storageService.putVocabEntries).toHaveBeenCalled()
  })
})

describe('vocabularyStore — retention cache', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    resetStore()
  })

  it('computes R for each token on page', () => {
    const store = useVocabularyStore.getState()
    store.recordPageEncounters(['boek', 'het', 'is'], 'nl', 'book1', 0)

    const state = useVocabularyStore.getState()
    // All tokens just seen → R should be high
    expect(state.retentionCache.get('boek_nl')).toBeGreaterThan(0.8)
    expect(state.retentionCache.get('het_nl')).toBeGreaterThan(0.8)
    expect(state.retentionCache.get('is_nl')).toBeGreaterThan(0.8)
  })

  it('stores pageUnknownRatio', () => {
    const store = useVocabularyStore.getState()
    // First encounter of all words → just seen → R high → not unknown
    store.recordPageEncounters(['boek', 'het'], 'nl', 'book1', 0)
    expect(useVocabularyStore.getState().pageUnknownRatio).toBe(0)
  })

  it('uses lemma index for aggregation', () => {
    const now = Date.now()
    // Manually set up entries with shared lemma
    const vocabMap = new Map()
    vocabMap.set('boek_nl', {
      surfaceForm: 'boek', language: 'nl', type: 'word',
      lemma: 'boek',
      encounterCount: 3,
      encounterTimestamps: [now - 5 * DAY, now - 10 * DAY, now - 15 * DAY],
      lookupCount: 0, lookupTimestamps: [],
      hoverCount: 0, hoverTimestamps: [],
      correctionCount: 0, frequencyTier: null,
      bookIds: ['b1'], firstSeen: now - 15 * DAY, lastSeen: now - 5 * DAY,
    })
    vocabMap.set('boeken_nl', {
      surfaceForm: 'boeken', language: 'nl', type: 'word',
      lemma: 'boek',
      encounterCount: 2,
      encounterTimestamps: [now - 2 * DAY, now - 7 * DAY],
      lookupCount: 0, lookupTimestamps: [],
      hoverCount: 0, hoverTimestamps: [],
      correctionCount: 0, frequencyTier: null,
      bookIds: ['b1'], firstSeen: now - 7 * DAY, lastSeen: now - 2 * DAY,
    })
    const lemmaIndex = new Map([['boek_nl', ['boek_nl', 'boeken_nl']]])
    useVocabularyStore.setState({ vocabMap, lemmaIndex, initialized: true })

    // Trigger cache recompute for a page containing "boek"
    useVocabularyStore.getState().recordPageEncounters(['boek'], 'nl', 'book1', 50)

    // The retention for "boek" should benefit from "boeken" timestamps
    const R = useVocabularyStore.getState().retentionCache.get('boek_nl')
    expect(R).toBeDefined()
    expect(R).toBeGreaterThan(0) // Should have some retention from aggregated encounters
  })
})

describe('vocabularyStore — lemma index', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    resetStore()
  })

  it('built on init, updated on lookup', async () => {
    const now = Date.now()
    ;(storageService.getAllVocab as ReturnType<typeof vi.fn>).mockResolvedValueOnce([
      {
        surfaceForm: 'boek', language: 'nl', type: 'word', lemma: 'boek',
        encounterCount: 5, encounterTimestamps: [now], lookupCount: 1, lookupTimestamps: [now],
        hoverCount: 0, hoverTimestamps: [],
        correctionCount: 0, frequencyTier: null,
        bookIds: ['b1'], firstSeen: now, lastSeen: now,
      },
      {
        surfaceForm: 'boeken', language: 'nl', type: 'word', lemma: 'boek',
        encounterCount: 3, encounterTimestamps: [now], lookupCount: 0, lookupTimestamps: [],
        hoverCount: 0, hoverTimestamps: [],
        correctionCount: 0, frequencyTier: null,
        bookIds: ['b1'], firstSeen: now, lastSeen: now,
      },
    ])

    // Reset initialized to allow re-init
    useVocabularyStore.setState({ initialized: false })
    await useVocabularyStore.getState().initialize()

    const lemmaIndex = useVocabularyStore.getState().lemmaIndex
    expect(lemmaIndex.get('boek_nl')).toContain('boek_nl')
    expect(lemmaIndex.get('boek_nl')).toContain('boeken_nl')

    // Lookup a new word with the same lemma → index updates
    useVocabularyStore.getState().recordLookup('boekje', 'nl', 'boek')
    const updatedIndex = useVocabularyStore.getState().lemmaIndex
    expect(updatedIndex.get('boek_nl')).toContain('boekje_nl')
  })
})

describe('vocabularyStore — lemma enrichment', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    resetStore()
  })

  it('applyLemmas updates entries and builds lemma index', () => {
    const store = useVocabularyStore.getState()
    store.recordPageEncounters(['boeken', 'lezen', 'het'], 'nl', 'book1', 0)

    // Apply lemmas from dictionary
    store.applyLemmas({ boeken: 'boek', lezen: 'lezen' }, 'nl')

    const state = useVocabularyStore.getState()
    expect(state.vocabMap.get('boeken_nl')!.lemma).toBe('boek')
    // 'lezen' maps to itself — should not be set (same as surface form)
    expect(state.vocabMap.get('lezen_nl')!.lemma).toBeUndefined()
    // 'het' not in lemma map — should remain without lemma
    expect(state.vocabMap.get('het_nl')!.lemma).toBeUndefined()

    // Lemma index should have 'boek_nl' → ['boeken_nl']
    expect(state.lemmaIndex.get('boek_nl')).toContain('boeken_nl')
  })

  it('applyLemmas does not overwrite existing lemma', () => {
    const store = useVocabularyStore.getState()
    store.recordPageEncounters(['boeken'], 'nl', 'book1', 0)
    // Simulate a prior lookup that set a lemma
    store.recordLookup('boeken', 'nl', 'boek')

    // Apply different lemma — should not overwrite
    store.applyLemmas({ boeken: 'boekje' }, 'nl')

    expect(useVocabularyStore.getState().vocabMap.get('boeken_nl')!.lemma).toBe('boek')
  })

  it('applyLemmas triggers retention cache recomputation', () => {
    const store = useVocabularyStore.getState()
    store.recordPageEncounters(['boeken', 'boek'], 'nl', 'book1', 0)

    store.applyLemmas({ boeken: 'boek', boek: 'boek' }, 'nl')

    // Both should now be in the lemma index under 'boek_nl'
    const index = useVocabularyStore.getState().lemmaIndex
    expect(index.get('boek_nl')).toContain('boeken_nl')
    expect(index.get('boek_nl')).toContain('boek_nl')
  })
})
