import type { TOCItem, Paragraph } from '@/types/book';
import type { PageBoundary } from '@/lib/pagination';

export interface TOCMapping {
  tocId: number;
  paragraphIndex: number;
  pageIndex: number;
}

/**
 * Normalize text for comparison: lowercase, strip diacritics, remove punctuation, collapse whitespace.
 * Unicode-aware to handle Dutch/Italian accented characters correctly.
 */
function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // strip diacritics
    .replace(/[^\p{L}\p{N}\s]/gu, '') // keep letters + numbers + whitespace
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Build a mapping from TOC item IDs to paragraph indices and page numbers.
 *
 * Strategy: Match TOC labels against heading paragraphs by normalized text comparison.
 * Assigns each TOC item to the first matching heading paragraph found after the
 * previous TOC item's position (preserving document order).
 */
export function buildTocMapping(
  toc: TOCItem[],
  paragraphs: Paragraph[],
  pages: PageBoundary[],
): Map<number, TOCMapping> {
  const result = new Map<number, TOCMapping>();

  // Build list of heading paragraphs with their indices
  const headings = paragraphs
    .filter(p => p.elementType === 'heading' || p.elementType === 'title')
    .map(p => ({ index: p.index, normalized: normalize(p.originalText) }));

  // Flatten TOC to process in order
  const flatToc: TOCItem[] = [];
  function flatten(items: TOCItem[]) {
    for (const item of items) {
      flatToc.push(item);
      if (item.subitems) flatten(item.subitems);
    }
  }
  flatten(toc);

  // Match each TOC item to a heading, preserving document order
  let searchStart = 0;
  for (const item of flatToc) {
    const normalizedLabel = normalize(item.label);
    if (!normalizedLabel) continue;

    // Search from the last matched position forward
    let bestMatch = -1;
    let bestScore = 0;

    for (let i = searchStart; i < headings.length; i++) {
      const heading = headings[i];
      // Exact match
      if (heading.normalized === normalizedLabel) {
        bestMatch = i;
        bestScore = 1;
        break;
      }
      // Contains match (TOC label is substring of heading or vice versa)
      if (heading.normalized.includes(normalizedLabel) || normalizedLabel.includes(heading.normalized)) {
        const score = Math.min(heading.normalized.length, normalizedLabel.length) /
                      Math.max(heading.normalized.length, normalizedLabel.length);
        if (score > bestScore) {
          bestMatch = i;
          bestScore = score;
        }
      }
    }

    if (bestMatch >= 0 && bestScore > 0.3) {
      const paragraphIndex = headings[bestMatch].index;
      const pageIndex = findPageForParagraph(paragraphIndex, pages);
      result.set(item.id, { tocId: item.id, paragraphIndex, pageIndex });
      searchStart = bestMatch + 1;
    }
  }

  return result;
}

/**
 * Find which page a paragraph belongs to.
 */
function findPageForParagraph(paragraphIndex: number, pages: PageBoundary[]): number {
  for (const page of pages) {
    if (paragraphIndex >= page.startParagraphIdx && paragraphIndex < page.endParagraphIdx) {
      return page.pageIndex;
    }
  }
  return 0;
}

/**
 * Find the active TOC item for a given page.
 * Returns the last TOC item whose page is <= the current page.
 */
export function findActiveTocItem(
  currentPage: number,
  tocMapping: Map<number, TOCMapping>,
  toc: TOCItem[],
): number | null {
  // Flatten TOC in document order
  const flatToc: TOCItem[] = [];
  function flatten(items: TOCItem[]) {
    for (const item of items) {
      flatToc.push(item);
      if (item.subitems) flatten(item.subitems);
    }
  }
  flatten(toc);

  // Find the last TOC item whose page <= currentPage
  let activeId: number | null = null;
  for (const item of flatToc) {
    const mapping = tocMapping.get(item.id);
    if (mapping && mapping.pageIndex <= currentPage) {
      activeId = item.id;
    }
  }

  return activeId;
}

/**
 * Get the ancestor chain for a TOC item (for auto-expanding parents).
 * Returns array of TOC item IDs from root to the item's parent.
 */
export function getAncestorIds(targetId: number, toc: TOCItem[]): number[] {
  const ancestors: number[] = [];

  function search(items: TOCItem[], path: number[]): boolean {
    for (const item of items) {
      if (item.id === targetId) {
        ancestors.push(...path);
        return true;
      }
      if (item.subitems) {
        if (search(item.subitems, [...path, item.id])) return true;
      }
    }
    return false;
  }

  search(toc, []);
  return ancestors;
}
