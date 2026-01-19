import type { ElementType } from '@/types/book';

/**
 * Determines if an element should be translated based on its type and content.
 *
 * Translation rules:
 * - paragraph, blockquote, list-item: Always translate
 * - heading, title: Translate only if contains at least one letter (skip "1", "I", "II", "---")
 * - metadata: Never translate (display only)
 */
export function shouldTranslateElement(elementType: ElementType | undefined, text: string): boolean {
  const type = elementType ?? 'paragraph';

  // Metadata is display-only, never translate
  if (type === 'metadata') {
    console.log(`[Filter] SKIP metadata: "${text.substring(0, 50)}..."`);
    return false;
  }

  // These types are always translated
  if (type === 'paragraph' || type === 'blockquote' || type === 'list-item') return true;

  // Headings and titles: only translate if they contain meaningful text
  if (type === 'heading' || type === 'title') {
    const trimmed = text.trim();

    // Skip Roman numerals only (I, V, X, L, C, D, M with optional separators)
    if (/^[IVXLCDM\s.\-—–]+$/i.test(trimmed)) {
      console.log(`[Filter] SKIP Roman numeral heading: "${trimmed}"`);
      return false;
    }

    // Skip digits only (with optional separators like "1.", "1:", "1 - 2")
    if (/^[\d\s.\-—–:,]+$/.test(trimmed)) {
      console.log(`[Filter] SKIP numeric heading: "${trimmed}"`);
      return false;
    }

    // Translate if has any letter (Unicode letter property)
    const hasLetter = /\p{L}/u.test(trimmed);
    if (!hasLetter) {
      console.log(`[Filter] SKIP heading without letters: "${trimmed}"`);
    }
    return hasLetter;
  }

  // Default: translate unknown types
  return true;
}
