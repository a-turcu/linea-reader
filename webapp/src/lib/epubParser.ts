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
  console.log('[EPUB] Creating book from ArrayBuffer, size:', arrayBuffer.byteLength);

  const book = ePub(arrayBuffer);

  // Wait for all book parts to be loaded
  await book.ready;
  console.log('[EPUB] Book ready');

  // Explicitly wait for spine to be loaded
  await book.loaded.spine;
  console.log('[EPUB] Spine loaded');

  // Also wait for navigation and metadata
  await book.loaded.metadata;
  await book.loaded.navigation;
  console.log('[EPUB] All parts loaded');

  console.log('[EPUB] Book spine:', book.spine);

  // Extract metadata
  const metadata = await extractMetadata(book);
  console.log('[EPUB] Metadata:', metadata);

  // Extract content from all spine sections
  const paragraphs = await extractContent(book, opts);
  console.log('[EPUB] Total paragraphs extracted:', paragraphs.length);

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

  // Use spine.each() to iterate through sections (correct epubjs API)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const spine = book.spine as any;
  console.log('[EPUB] Spine object:', spine);
  console.log('[EPUB] Spine length:', spine?.length);

  // Collect all sections first
  const sections: EpubSection[] = [];

  // Method 1: Try spine.each() (the documented API)
  if (spine && typeof spine.each === 'function') {
    spine.each((section: EpubSection) => {
      sections.push(section);
    });
    console.log('[EPUB] Got sections via each():', sections.length);
  }

  // Method 2: Fallback to iterating by index
  if (sections.length === 0 && spine && typeof spine.get === 'function') {
    console.log('[EPUB] Trying spine.get(index) method...');
    let index = 0;
    let section = spine.get(index);
    while (section) {
      sections.push(section);
      index++;
      section = spine.get(index);
    }
    console.log('[EPUB] Got sections via get():', sections.length);
  }

  // Method 3: Check for spineItems array
  if (sections.length === 0 && spine?.spineItems) {
    console.log('[EPUB] Trying spineItems array...');
    sections.push(...spine.spineItems);
    console.log('[EPUB] Got sections via spineItems:', sections.length);
  }

  if (sections.length === 0) {
    console.error('[EPUB] Could not find any sections in spine!');
    return paragraphs;
  }

  // Process each section
  for (let i = 0; i < sections.length; i++) {
    const section = sections[i];
    try {
      console.log(`[EPUB] Loading section ${i + 1}/${sections.length}:`, section.href);

      // Try render() first (returns HTML string), then parse it
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const sectionAny = section as any;

      let doc: Document | null = null;

      // Method 1: Use render() to get HTML string
      if (typeof sectionAny.render === 'function') {
        try {
          const html = await sectionAny.render(book.load.bind(book));
          console.log('[EPUB] Got HTML from render(), length:', html?.length);
          if (html) {
            const parser = new DOMParser();
            doc = parser.parseFromString(html, 'text/html');
          }
        } catch (e) {
          console.warn('[EPUB] render() failed:', e);
        }
      }

      // Method 2: Use load() to get document
      if (!doc && typeof sectionAny.load === 'function') {
        try {
          doc = await sectionAny.load(book.load.bind(book));
          console.log('[EPUB] Got doc from load():', doc);
        } catch (e) {
          console.warn('[EPUB] load() failed:', e);
        }
      }

      if (!doc) {
        console.warn(`[EPUB] Could not load section ${i + 1}`);
        continue;
      }

      // Check what we got
      console.log('[EPUB] Doc body:', doc.body ? 'exists' : 'null');

      // Extract paragraphs from this section
      const sectionParagraphs = extractParagraphsFromDocument(
        doc,
        paragraphIndex,
        options
      );

      console.log(`[EPUB] Section ${i + 1} paragraphs:`, sectionParagraphs.length);
      paragraphs.push(...sectionParagraphs);
      paragraphIndex += sectionParagraphs.length;

      // Unload to free memory
      if (typeof sectionAny.unload === 'function') {
        sectionAny.unload();
      }
    } catch (error) {
      console.warn(`[EPUB] Failed to load section ${i + 1}:`, error);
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
