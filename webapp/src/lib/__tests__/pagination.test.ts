import { describe, it, expect } from 'vitest'
import { calculatePages, getParagraphsForPage, getPreloadPages } from '../pagination'
import type { Paragraph } from '@/types/book'

function makeParagraphs(wordCounts: number[]): Paragraph[] {
  return wordCounts.map((count, i) => ({
    index: i,
    originalText: Array(count).fill('word').join(' '),
    status: 'pending' as const,
  }))
}

describe('calculatePages', () => {
  it('returns empty array for no paragraphs', () => {
    expect(calculatePages([])).toEqual([])
  })

  it('puts small content on a single page', () => {
    const paragraphs = makeParagraphs([50, 50, 50])
    const pages = calculatePages(paragraphs)
    expect(pages).toHaveLength(1)
    expect(pages[0].startParagraphIdx).toBe(0)
    expect(pages[0].endParagraphIdx).toBe(3)
    expect(pages[0].wordCount).toBe(150)
  })

  it('splits into multiple pages at paragraph boundaries', () => {
    const paragraphs = makeParagraphs([200, 200, 200, 200])
    const pages = calculatePages(paragraphs)
    expect(pages.length).toBeGreaterThan(1)
    for (const page of pages) {
      expect(page.wordCount).toBeGreaterThan(0)
    }
    pages.forEach((page, i) => {
      expect(page.pageIndex).toBe(i)
    })
  })

  it('gives very long paragraphs their own page', () => {
    const paragraphs = makeParagraphs([600])
    const pages = calculatePages(paragraphs)
    expect(pages).toHaveLength(1)
    expect(pages[0].wordCount).toBe(600)
  })

  it('covers all paragraphs with no gaps', () => {
    const paragraphs = makeParagraphs([100, 150, 200, 250, 300, 100])
    const pages = calculatePages(paragraphs)
    expect(pages[0].startParagraphIdx).toBe(0)
    expect(pages[pages.length - 1].endParagraphIdx).toBe(paragraphs.length)
    for (let i = 1; i < pages.length; i++) {
      expect(pages[i].startParagraphIdx).toBe(pages[i - 1].endParagraphIdx)
    }
  })

  it('respects custom targetWordsPerPage', () => {
    const paragraphs = makeParagraphs([100, 100, 100, 100, 100, 100])
    const pages = calculatePages(paragraphs, 200)
    expect(pages.length).toBeGreaterThanOrEqual(2)
  })
})

describe('getParagraphsForPage', () => {
  it('returns null for invalid page index', () => {
    const pages = calculatePages(makeParagraphs([100, 100]))
    expect(getParagraphsForPage(pages, 999)).toBeNull()
    expect(getParagraphsForPage(pages, -1)).toBeNull()
  })

  it('returns correct range for valid page', () => {
    const pages = calculatePages(makeParagraphs([100, 100]))
    const range = getParagraphsForPage(pages, 0)
    expect(range).not.toBeNull()
    expect(range!.start).toBe(0)
    expect(range!.end).toBeGreaterThan(0)
  })
})

describe('getPreloadPages', () => {
  it('returns current page plus next N', () => {
    const pages = calculatePages(makeParagraphs([200, 200, 200, 200, 200, 200]))
    const preload = getPreloadPages(pages, 0, 2)
    expect(preload[0]).toBe(0)
    expect(preload.length).toBeLessThanOrEqual(3)
  })

  it('does not exceed total page count', () => {
    const pages = calculatePages(makeParagraphs([200, 200]))
    const preload = getPreloadPages(pages, 0, 10)
    expect(preload.length).toBeLessThanOrEqual(pages.length)
  })
})
