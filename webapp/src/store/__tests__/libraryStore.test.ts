import { describe, it, expect, vi, beforeEach } from 'vitest'

// Mock IndexedDB storage service
vi.mock('@/lib/db', () => ({
  storageService: {
    getAllBooks: vi.fn().mockResolvedValue([]),
    putBook: vi.fn().mockResolvedValue(undefined),
    deleteBook: vi.fn().mockResolvedValue(undefined),
    putBooks: vi.fn().mockResolvedValue(undefined),
    updateBook: vi.fn().mockResolvedValue(undefined),
  },
}))

vi.mock('@/lib/samples/sampleBooks', () => ({
  sampleBooksToSeed: vi.fn(() => []),
  dismissSample: vi.fn(),
}))

import { useLibraryStore } from '../libraryStore'
import { sampleBooksToSeed, dismissSample } from '@/lib/samples/sampleBooks'
import { storageService } from '@/lib/db'
import type { Book } from '@/types/book'

function makeBook(id: string, overrides: Partial<Book> = {}): Book {
  return {
    id,
    title: `Book ${id}`,
    author: undefined,
    sourceLanguage: 'nl',
    targetLanguage: 'en',
    createdAt: 1000,
    updatedAt: 1000,
    progress: 0,
    paragraphCount: 10,
    format: 'txt',
    hash: `hash-${id}`,
    ...overrides,
  }
}

function resetStore() {
  useLibraryStore.setState({
    books: [],
    selectedBookId: null,
    isLoading: false,
    backgroundStatus: new Map(),
  })
}

describe('libraryStore — IndexedDB hydration', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    resetStore()
  })

  it('initialize hydrates books from IDB', async () => {
    (storageService.getAllBooks as ReturnType<typeof vi.fn>).mockResolvedValueOnce([
      makeBook('b1'),
      makeBook('b2'),
    ])

    await useLibraryStore.getState().initialize()

    expect(useLibraryStore.getState().books.map(b => b.id)).toEqual(['b1', 'b2'])
    expect(useLibraryStore.getState().isLoading).toBe(false)
  })
})

describe('libraryStore — write-through persistence', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    resetStore()
  })

  it('addBook writes through to IDB before updating state', async () => {
    await useLibraryStore.getState().addBook(makeBook('b1'))

    expect(storageService.putBook).toHaveBeenCalledTimes(1)
    expect(storageService.putBook).toHaveBeenCalledWith(expect.objectContaining({ id: 'b1' }))
    expect(useLibraryStore.getState().books).toHaveLength(1)
  })

  it('removeBook deletes from IDB and drops it from state', async () => {
    useLibraryStore.setState({ books: [makeBook('b1'), makeBook('b2')] })

    await useLibraryStore.getState().removeBook('b1')

    expect(storageService.deleteBook).toHaveBeenCalledWith('b1')
    expect(useLibraryStore.getState().books.map(b => b.id)).toEqual(['b2'])
  })

  it('updateBook writes patches to IDB and merges into state', async () => {
    useLibraryStore.setState({ books: [makeBook('b1')] })

    await useLibraryStore.getState().updateBook('b1', { progress: 0.5 })

    expect(storageService.updateBook).toHaveBeenCalledWith('b1', expect.objectContaining({ progress: 0.5 }))
    expect(useLibraryStore.getState().books[0].progress).toBe(0.5)
  })
})
describe('sample books', () => {
  beforeEach(() => {
    useLibraryStore.setState({ books: [] })
    vi.clearAllMocks()
  })

  it('initialize seeds sample books returned by sampleBooksToSeed', async () => {
    const sample = makeBook('sample-nl', { isSample: true })
    vi.mocked(storageService.getAllBooks).mockResolvedValueOnce([makeBook('a')])
    vi.mocked(sampleBooksToSeed).mockReturnValueOnce([sample])
    await useLibraryStore.getState().initialize()
    expect(storageService.putBooks).toHaveBeenCalledWith([sample])
    expect(useLibraryStore.getState().books.map(b => b.id)).toEqual(['a', 'sample-nl'])
  })

  it('removeBook dismisses sample books only', async () => {
    await useLibraryStore.getState().removeBook('sample-de')
    await useLibraryStore.getState().removeBook('user-book')
    expect(dismissSample).toHaveBeenCalledTimes(1)
    expect(dismissSample).toHaveBeenCalledWith('sample-de')
  })
})
