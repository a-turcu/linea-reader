/**
 * Word Overlay Styling Configuration
 *
 * Adjust these values to control how word-for-word translations appear.
 */

export const wordOverlayConfig = {
  /**
   * Vertical position of the translation relative to the word.
   * - '1em' or 'full' = translation starts at the bottom of the word (more gap)
   * - '0.85em' = just below the baseline (default)
   * - '0.7em' = closer, may overlap with descenders (g, y, p)
   */
  translationTop: '2.6em',

  /**
   * Font size of the translation text relative to the main text.
   * - '0.6em' = 60% of the main text size (default)
   * - '0.5em' = smaller
   * - '0.7em' = larger
   */
  translationFontSize: '0.5em',

  /**
   * Minimum line height for the original text column.
   * Must be large enough to accommodate translations without overlap.
   * - 1.8 = default, provides space for 0.6em translations
   * - Increase if translations overlap with the next line
   */
  minLineHeight: 2.2,
};
