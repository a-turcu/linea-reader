/**
 * Column Sync Configuration
 *
 * Controls the visual sync mechanism between original and translation columns.
 * Adjust these values to experiment with different sync behaviors.
 */

export const columnSyncConfig = {
  /**
   * Enable/disable column sync mechanism.
   */
  enabled: true,

  /**
   * Maximum allowed vertical drift (in pixels) before inserting a line break.
   * - ~35px = 1 line at typical font/line-height
   * - ~70px = 2 lines
   */
  driftThreshold: 40,

  /**
   * Check for drift every N sentences.
   * - 1 = check every sentence
   * - Higher values = less frequent checks
   */
  checkInterval: 1,

  /**
   * Maximum allowed drift (in pixels) for sentences that start a paragraph.
   * Applied as a secondary adjustment after the main sync.
   * - ~35px = 1 line
   */
  paragraphStartDriftThreshold: 35,
};
