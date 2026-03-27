import type { VocabEntry, KnowledgeState } from '@/types/vocabulary';

// ─── Constants ──────────────────────────────────────────────────────

const BASE_STABILITY_MS = 86400000; // 1 day in ms
const DAY_MS = 86400000;
const MAX_SPACING_BONUS = 10;
const MIN_STABILITY_FACTOR = 0.2;

// ─── Retention Model ────────────────────────────────────────────────

/**
 * Aggregate encounter timestamps across all surface forms sharing a lemma.
 * Returns union of timestamps, sorted descending, trimmed to 10.
 */
export function aggregateTimestamps(entry: VocabEntry, siblingEntries: VocabEntry[]): number[] {
  const all = [...entry.encounterTimestamps];
  for (const sibling of siblingEntries) {
    all.push(...sibling.encounterTimestamps);
  }
  all.sort((a, b) => b - a); // descending (newest first)
  return all.slice(0, 10);
}

/**
 * Compute retention probability R(t) for a vocabulary entry.
 *
 * Formula: R(t) = e^(-(max(0, t - lastSeen)) / effectiveStability)
 *
 * Stability grows with spaced encounters:
 *   S = BASE_STABILITY * (1 + spacingBonus) * log2(encounterCount + 1)
 *   spacingBonus = avgInterval / 1 day (capped at 10)
 *
 * Negative signals (hovers/lookups) reduce stability within a time window.
 */
export function computeRetention(entry: VocabEntry, now: number): number {
  if (entry.encounterCount === 0) return 0;

  // Time elapsed since last seen
  const elapsed = Math.max(0, now - entry.lastSeen);

  // Encounter factor: log2(n + 1)
  const encounterFactor = Math.log2(entry.encounterCount + 1);

  // Compute spacing bonus from timestamps
  const timestamps = entry.encounterTimestamps;
  let spacingBonus = 0;

  if (timestamps.length >= 2) {
    // Compute weighted average of inter-encounter intervals
    // Timestamps are sorted newest-first
    const intervals: number[] = [];
    for (let i = 0; i < timestamps.length - 1; i++) {
      intervals.push(Math.abs(timestamps[i] - timestamps[i + 1]));
    }

    // First 3 intervals get 2x weight, rest get 1x
    let weightedSum = 0;
    let weightSum = 0;
    for (let i = 0; i < intervals.length; i++) {
      const weight = i < 3 ? 2 : 1;
      weightedSum += intervals[i] * weight;
      weightSum += weight;
    }

    const avgInterval = weightedSum / weightSum;
    spacingBonus = Math.min(avgInterval / DAY_MS, MAX_SPACING_BONUS);
  }

  // Base stability
  const S = BASE_STABILITY_MS * (1 + spacingBonus) * encounterFactor;

  // Negative signals: time-windowed counting
  const recentWindow = 2 * S;
  const recentLookups = (entry.lookupTimestamps ?? []).filter(
    ts => (now - ts) < recentWindow
  ).length;
  const recentHovers = (entry.hoverTimestamps ?? []).filter(
    ts => (now - ts) < recentWindow
  ).length;

  const stabilityPenalty = recentLookups * 1.0 + recentHovers * 0.5;
  const effectiveStability = S * Math.max(MIN_STABILITY_FACTOR, 1 - stabilityPenalty * 0.1);

  // Retention
  const R = Math.exp(-elapsed / effectiveStability);
  return Math.min(R, 1.0);
}

/**
 * Map retention probability to opacity (continuous curve).
 * R = 0 (forgotten) → 1.0 (fully visible)
 * R = 1 (just seen) → 0.3 (maximally dimmed)
 * Clamped to [0.3, 1.0].
 */
export function getRetentionOpacity(R: number): number {
  const opacity = 1.0 - R * 0.7;
  return Math.max(0.3, Math.min(1.0, opacity));
}

/**
 * Map retention probability to discrete display state.
 */
export function getRetentionState(R: number): KnowledgeState {
  if (R < 0.2) return 'unknown';
  if (R < 0.7) return 'learning';
  return 'known';
}

// ─── Legacy Wrappers (backward compat) ──────────────────────────────

/**
 * Estimate knowledge state from encounter data.
 * Now a thin wrapper over the retention model.
 */
export function estimateKnowledgeState(entry: VocabEntry): KnowledgeState {
  return getRetentionState(computeRetention(entry, Date.now()));
}

/**
 * Get opacity for a translation word based on knowledge state.
 * Kept for code that still uses discrete states.
 */
export function getOpacity(state: KnowledgeState): number {
  switch (state) {
    case 'unknown': return 1.0;
    case 'learning': return 0.75;
    case 'known': return 0.5;
  }
}

/**
 * Calculate vocabulary coverage for a list of source tokens.
 *
 * Returns fraction 0-1 of tokens that are in the known set.
 * Known set keys are formatted as "surfaceform_language" (lowercase).
 */
export function calculateCoverage(
  tokens: string[],
  knownSet: Set<string>,
  language: string,
): number {
  if (tokens.length === 0) return 0;
  const known = tokens.filter(t => knownSet.has(`${t.toLowerCase()}_${language}`)).length;
  return known / tokens.length;
}
