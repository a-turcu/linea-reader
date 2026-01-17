import ePub, { Book as EpubBook } from 'epubjs';
import type { Paragraph, ElementType } from '@/types/book';
import {
  detectElementTypeFromDOM,
  detectHeadingFromText,
  guessHeadingLevel,
} from './elementTypeDetector';

// Section interface (epubjs types are incomplete)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
interface EpubSection {
  href: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  load: (request: any) => Promise<Document>;
  unload: () => void;
}

// Extended spine type to include spineItems (not in @types/epubjs)
interface ExtendedSpine {
  spineItems?: EpubSection[];
  each?: (callback: (section: EpubSection) => void) => void;
}

export interface ParsedEpub {
  title: string;
  author?: string;
  language?: string;
  coverImageUrl?: string;
  paragraphs: Paragraph[];
}

export interface ParseOptions {
  detectHeadings?: boolean; // Enable heading detection (default: true)
  skipMetadata?: boolean; // Skip metadata elements (default: true)
}

const DEFAULT_OPTIONS: ParseOptions = {
  detectHeadings: true,
  skipMetadata: true,
};

// Elements to extract text from
const TEXT_ELEMENTS = ['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'li', 'div'];

// Elements to skip (typically metadata or navigation)
const SKIP_CLASSES = ['toc', 'nav', 'footnote', 'endnote', 'copyright', 'colophon'];

/**
 * Parse an EPUB file and extract content with element type detection
 */
export async function parseEpub(
  file: File,
  options: ParseOptions = {}
): Promise<ParsedEpub> {
  const opts = { ...DEFAULT_OPTIONS, ...options };
  const arrayBuffer = await file.arrayBuffer();
  const book = ePub(arrayBuffer);

  await book.ready;

  // Extract metadata
  const metadata = await extractMetadata(book);

  // Extract content from all spine sections
  const paragraphs = await extractContent(book, opts);

  return {
    ...metadata,
    paragraphs,
  };
}

/**
 * Extract book metadata
 */
async function extractMetadata(book: EpubBook): Promise<Omit<ParsedEpub, 'paragraphs'>> {
  const metadata = book.packaging?.metadata || {};

  let coverImageUrl: string | undefined;
  try {
    const coverUrl = await book.coverUrl();
    if (coverUrl) {
      coverImageUrl = coverUrl;
    }
  } catch {
    // Cover not available
  }

  return {
    title: metadata.title || 'Untitled',
    author: metadata.creator || undefined,
    language: metadata.language || undefined,
    coverImageUrl,
  };
}

/**
 * Extract content from all spine sections
 */
async function extractContent(
  book: EpubBook,
  options: ParseOptions
): Promise<Paragraph[]> {
  const paragraphs: Paragraph[] = [];
  let paragraphIndex = 0;

  // Get spine items (use type assertion for missing types)
  const spine = book.spine as unknown as ExtendedSpine;
  const spineItems = spine?.spineItems || [];

  for (const item of spineItems) {
    try {
      // Load section content
      const doc = await item.load(book.load.bind(book));
      if (!doc) continue;

      // Extract paragraphs from this section
      const sectionParagraphs = extractParagraphsFromDocument(
        doc,
        paragraphIndex,
        options
      );

      paragraphs.push(...sectionParagraphs);
      paragraphIndex += sectionParagraphs.length;

      // Unload to free memory
      item.unload();
    } catch (error) {
      console.warn(`Failed to load section ${item.href}:`, error);
    }
  }

  return paragraphs;
}

/**
 * Extract paragraphs from a loaded section document
 */
function extractParagraphsFromDocument(
  doc: Document,
  startIndex: number,
  options: ParseOptions
): Paragraph[] {
  const paragraphs: Paragraph[] = [];
  let currentIndex = startIndex;

  // Get body content
  const body = doc.body;
  if (!body) return paragraphs;

  // Find all text-containing elements
  const elements = body.querySelectorAll(TEXT_ELEMENTS.join(','));

  for (const element of elements) {
    // Skip if inside a skip class
    if (shouldSkipElement(element)) continue;

    // Get text content
    const text = getTextContent(element);
    if (!text) continue;

    // Detect element type
    const detected = detectElementTypeFromDOM(element);
    let elementType: ElementType = detected.type;
    let headingLevel = detected.level;

    // Apply text-based heuristics if we detected paragraph but it looks like a heading
    if (options.detectHeadings && elementType === 'paragraph') {
      if (detectHeadingFromText(text)) {
        elementType = 'heading';
        headingLevel = guessHeadingLevel(text);
      }
    }

    // Skip metadata if option is enabled
    if (options.skipMetadata && elementType === 'metadata') {
      continue;
    }

    paragraphs.push({
      index: currentIndex,
      originalText: text,
      status: 'pending',
      elementType,
      headingLevel,
    });

    currentIndex++;
  }

  return paragraphs;
}

/**
 * Check if an element should be skipped (navigation, footnotes, etc.)
 */
function shouldSkipElement(element: Element): boolean {
  // Check element's own classes
  const classes = (element.className || '').toLowerCase();
  for (const skipClass of SKIP_CLASSES) {
    if (classes.includes(skipClass)) return true;
  }

  // Check EPUB type
  const epubType = element.getAttribute('epub:type');
  if (epubType) {
    if (epubType.includes('toc') || epubType.includes('footnote')) return true;
  }

  // Check if inside a skipped parent
  let parent = element.parentElement;
  while (parent && parent !== element.ownerDocument?.body) {
    const parentClasses = (parent.className || '').toLowerCase();
    for (const skipClass of SKIP_CLASSES) {
      if (parentClasses.includes(skipClass)) return true;
    }
    parent = parent.parentElement;
  }

  return false;
}

/**
 * Get clean text content from an element
 */
function getTextContent(element: Element): string {
  // Clone to avoid modifying original
  const clone = element.cloneNode(true) as Element;

  // Remove nested block elements to avoid duplication
  // (we'll process them separately)
  const nestedBlocks = clone.querySelectorAll(TEXT_ELEMENTS.join(','));
  nestedBlocks.forEach((nested) => {
    // Only remove if it's a direct child or close descendant
    // to avoid removing text from spans/links
    if (nested.parentElement === clone) {
      nested.remove();
    }
  });

  // Get text and clean up whitespace
  const text = clone.textContent?.trim() || '';

  // Normalize whitespace
  return text.replace(/\s+/g, ' ');
}
