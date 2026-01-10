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
   * Maximum allowed vertical drift (in pixels) before creating a sync point.
   * - ~35px = 1 line at typical font/line-height
   * - ~70px = 2 lines
   */
  driftThreshold: 40,

  /**
   * Minimum number of sentences between sync points.
   * Prevents too many short chunks.
   * - 2 = at least 2 sentences per chunk
   * - 3 = at least 3 sentences per chunk
   */
  minSentencesBetweenSync: 3,
};
