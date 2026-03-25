import type { VocabEntry, KnowledgeState } from '@/types/vocabulary';

/**
 * Estimate knowledge state from encounter data.
 *
 * Rules (from CEO plan):
 * - 3+ lookups → always "learning" (word is still being looked up)
 * - 20+ passive encounters OR 3+ encounters across 2+ books → "known"
 * - Any encounters > 0 → "learning"
 * - Otherwise → "unknown"
 */
export function estimateKnowledgeState(entry: VocabEntry): KnowledgeState {
  // Lookups override: if the user keeps looking it up, it's not known
  if (entry.lookupCount >= 3) return 'learning';

  // Known thresholds
  const hasEnoughEncounters = entry.encounterCount >= 20;
  const hasContextVariety = entry.bookIds.length >= 2 && entry.encounterCount >= 3;

  if (hasEnoughEncounters || hasContextVariety) return 'known';

  // Any encounters at all = learning
  if (entry.encounterCount > 0) return 'learning';

  return 'unknown';
}

/**
 * Get opacity for a translation word based on knowledge state.
 *
 * Goal: make UNKNOWN words stand out by dimming known ones.
 * - Unknown: 1.0 (full opacity — draws the eye)
 * - Learning: 0.75 (slightly dimmed)
 * - Known: 0.5 (dimmed but still readable)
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
