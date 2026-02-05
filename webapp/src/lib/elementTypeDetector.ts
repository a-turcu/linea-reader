import type { ElementType } from '@/types/book';

export interface DetectedElement {
  type: ElementType;
  level?: number; // 1-6 for heading levels
}

/**
 * Detect element type from an HTML/DOM element
 */
export function detectElementTypeFromDOM(element: Element): DetectedElement {
  const tagName = element.tagName.toLowerCase();

  // Direct heading tags
  if (/^h[1-6]$/.test(tagName)) {
    const level = parseInt(tagName[1]);
    return { type: 'heading', level };
  }

  // Semantic elements
  if (tagName === 'blockquote') return { type: 'blockquote' };
  if (tagName === 'li') return { type: 'list-item' };

  // Class-based detection
  const classes = (element.className || '').toLowerCase();
  if (classes.includes('title') || classes.includes('chapter-title')) {
    return { type: 'heading', level: 1 };
  }
  if (classes.includes('subtitle') || classes.includes('section-title')) {
    return { type: 'heading', level: 2 };
  }

  // EPUB-specific attributes
  const epubType = element.getAttribute('epub:type');
  if (epubType) {
    if (epubType.includes('chapter') || epubType.includes('title')) {
      return { type: 'heading', level: 1 };
    }
    if (epubType.includes('bridgehead') || epubType.includes('subtitle')) {
      return { type: 'heading', level: 2 };
    }
  }

  return { type: 'paragraph' };
}

/**
 * Detect if text content is likely a heading based on heuristics
 * Used when DOM detection is insufficient or unavailable
 */
export function detectHeadingFromText(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;

  // Count words
  const wordCount = trimmed.split(/\s+/).length;

  // Very long text is almost certainly not a heading
  if (wordCount > 15) return false;

  // Text ending with sentence punctuation is likely prose
  if (/[.,:;]$/.test(trimmed)) return false;

  // Chapter/Part patterns (English, Dutch, Italian, German, French, Spanish)
  const chapterPatterns = [
    /^(chapter|part|section|book|prologue|epilogue)\s+[\divxlc]+/i,
    /^(hoofdstuk|deel)\s+[\divxlc]+/i, // Dutch
    /^(capitolo|parte|sezione)\s+[\divxlc]+/i, // Italian
    /^(kapitel|teil|abschnitt)\s+[\divxlc]+/i, // German
    /^(chapitre|partie)\s+[\divxlc]+/i, // French
    /^(cap[ií]tulo|parte|secci[oó]n)\s+[\divxlc]+/i, // Spanish
  ];

  for (const pattern of chapterPatterns) {
    if (pattern.test(trimmed)) return true;
  }

  // All caps short text (common for titles)
  if (trimmed === trimmed.toUpperCase() && wordCount < 8 && /[A-Z]/.test(trimmed)) {
    return true;
  }

  // Numbered sections: "1.", "1.1", "I.", "II." etc.
  if (/^[\dIVXivx]+(\.\d+)*\.?\s/.test(trimmed) && wordCount < 10) {
    return true;
  }

  // Very short text without ending punctuation (2-4 words)
  if (wordCount <= 4 && !/[.!?]$/.test(trimmed)) {
    return true;
  }

  return false;
}

/**
 * Guess heading level from text content
 * Lower numbers = higher importance (h1 > h2 > h3)
 */
export function guessHeadingLevel(text: string): number {
  const trimmed = text.trim();
  const wordCount = trimmed.split(/\s+/).length;

  // Very short (1-2 words) = likely major heading
  if (wordCount <= 2) return 1;

  // Chapter/Part at start = major heading
  if (/^(chapter|part|hoofdstuk|deel|capitolo|parte|kapitel|teil|chapitre|partie|cap[ií]tulo)/i.test(trimmed)) {
    return 1;
  }

  // All caps = emphasis, likely h2
  if (trimmed === trimmed.toUpperCase() && /[A-Z]/.test(trimmed)) {
    return 2;
  }

  // Numbered sections = h2 or h3
  if (/^[\dIVXivx]+(\.\d+)*\.?\s/.test(trimmed)) {
    const hasSubnumber = /\.\d+/.test(trimmed);
    return hasSubnumber ? 3 : 2;
  }

  // Default to h3 for other detected headings
  return 3;
}
