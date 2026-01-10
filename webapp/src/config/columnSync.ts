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
   * Maximum allowed vertical drift (in pixels) before inserting a sync spacer.
   * - Lower values = more frequent sync points, tighter alignment
   * - Higher values = fewer sync points, more drift allowed
   * - ~40px ≈ 2 lines at typical font size
   */
  driftThreshold: 40,

  /**
   * Check for drift every N sentences.
   * - Lower values = more responsive sync, more computation
   * - Higher values = less frequent checks, may miss drift
   */
  checkInterval: 3,
};
