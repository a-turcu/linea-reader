/**
 * Pagination utilities for splitting book content into pages.
 *
 * Pages are calculated based on word count, always breaking at paragraph boundaries.
 * This ensures natural reading flow without mid-paragraph splits.
 */

import type { Paragraph } from '@/types/book';

export interface PageBoundary {
  pageIndex: number;
  startParagraphIdx: number;  // inclusive
  endParagraphIdx: number;    // exclusive
  wordCount: number;
}

// Default target words per page (~300 words = ~3 min reading at 100 wpm)
const DEFAULT_TARGET_WORDS = 300;
const MIN_WORDS_PER_PAGE = 150;  // Don't create tiny pages
const MAX_WORDS_PER_PAGE = 500;  // Cap very long pages

/**
 * Count words in a text string.
 */
function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(w => w.length > 0).length;
}

/**
 * Calculate page boundaries for a list of paragraphs.
 *
 * Algorithm:
 * 1. Accumulate paragraphs until we reach target word count
 * 2. If adding next paragraph would exceed max, start new page
 * 3. Never split mid-paragraph
 * 4. Handle edge cases: very long paragraphs get their own page
 *
 * @param paragraphs - Array of paragraphs to paginate
 * @param targetWordsPerPage - Target words per page (default 300)
 * @returns Array of page boundaries
 */
export function calculatePages(
  paragraphs: Paragraph[],
  targetWordsPerPage: number = DEFAULT_TARGET_WORDS
): PageBoundary[] {
  if (paragraphs.length === 0) {
    return [];
  }

  const pages: PageBoundary[] = [];
  let currentPage: PageBoundary = {
    pageIndex: 0,
    startParagraphIdx: 0,
    endParagraphIdx: 0,
    wordCount: 0
  };

  for (let i = 0; i < paragraphs.length; i++) {
    const para = paragraphs[i];
    const paraWords = countWords(para.originalText);

    // Case 1: Current page is empty - always add first paragraph
    if (currentPage.wordCount === 0) {
      currentPage.wordCount = paraWords;
      currentPage.endParagraphIdx = i + 1;
      continue;
    }

    // Case 2: Adding this paragraph would exceed max and we have enough words
    if (currentPage.wordCount + paraWords > MAX_WORDS_PER_PAGE &&
        currentPage.wordCount >= MIN_WORDS_PER_PAGE) {
      // Save current page and start new one
      pages.push(currentPage);
      currentPage = {
        pageIndex: pages.length,
        startParagraphIdx: i,
        endParagraphIdx: i + 1,
        wordCount: paraWords
      };
      continue;
    }

    // Case 3: We've reached target and this paragraph would push us over
    if (currentPage.wordCount >= targetWordsPerPage &&
        currentPage.wordCount + paraWords > targetWordsPerPage * 1.2) {
      // Save current page and start new one
      pages.push(currentPage);
      currentPage = {
        pageIndex: pages.length,
        startParagraphIdx: i,
        endParagraphIdx: i + 1,
        wordCount: paraWords
      };
      continue;
    }

    // Case 4: Add paragraph to current page
    currentPage.wordCount += paraWords;
    currentPage.endParagraphIdx = i + 1;
  }

  // Don't forget the last page
  if (currentPage.wordCount > 0) {
    pages.push(currentPage);
  }

  return pages;
}

/**
 * Get the page index that contains a specific paragraph.
 */
export function getPageForParagraph(
  pages: PageBoundary[],
  paragraphIdx: number
): number {
  for (const page of pages) {
    if (paragraphIdx >= page.startParagraphIdx && paragraphIdx < page.endParagraphIdx) {
      return page.pageIndex;
    }
  }
  return pages.length - 1; // Default to last page
}

/**
 * Get paragraph indices for a specific page.
 */
export function getParagraphsForPage(
  pages: PageBoundary[],
  pageIndex: number
): { start: number; end: number } | null {
  const page = pages[pageIndex];
  if (!page) return null;
  return {
    start: page.startParagraphIdx,
    end: page.endParagraphIdx
  };
}

/**
 * Get pages that should be pre-loaded (current + next N pages).
 */
export function getPreloadPages(
  pages: PageBoundary[],
  currentPageIndex: number,
  preloadCount: number = 2
): number[] {
  const pageIndices: number[] = [];
  for (let i = currentPageIndex; i < Math.min(currentPageIndex + preloadCount + 1, pages.length); i++) {
    pageIndices.push(i);
  }
  return pageIndices;
}
