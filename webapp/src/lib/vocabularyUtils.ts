import type { VocabEntry, KnowledgeState } from '@/types/vocabulary';

// ─── Constants ──────────────────────────────────────────────────────

const BASE_STABILITY_MS = 86400000; // 1 day in ms

/** Familiarity threshold per frequency tier to transition out of 'unknown' */
export const TIER_THRESHOLDS: Record<1 | 2 | 3 | 4, number> = {
  1: 15,
  2: 25,
  3: 35,
  4: 50,
};

/** Passive path: high-frequency words can become known without active interaction */
export const PASSIVE_PATH_REQUIREMENTS: Record<1 | 2 | 3 | 4, { encounters: number; sessions: number }> = {
  1: { encounters: 5, sessions: 2 },
  2: { encounters: 10, sessions: 3 },
  3: { encounters: 15, sessions: 3 },
  4: { encounters: 20, sessions: 4 },
};

// ─── Frequency Data ─────────────────────────────────────────────────

/** Module-level cache: language → Map<word, rank> */
const frequencyCache = new Map<string, Map<string, number>>();

/** Promise cache to deduplicate concurrent loads */
const loadPromises = new Map<string, Promise<void>>();

/**
 * Load frequency data from /data/freq-{language}.json via fetch.
 * Caches in module-level Map. Safe to call multiple times.
 */
export async function loadFrequencyData(language: string): Promise<void> {
  if (frequencyCache.has(language)) return;

  const existing = loadPromises.get(language);
  if (existing) return existing;

  const promise = (async () => {
    try {
      const resp = await fetch(`/data/freq-${language}.json`);
      if (!resp.ok) {
        console.warn(`[Vocabulary] Failed to load frequency data for ${language}: ${resp.status}`);
        return;
      }
      const data: Record<string, number> = await resp.json();
      const map = new Map<string, number>();
      for (const [word, rank] of Object.entries(data)) {
        map.set(word.toLowerCase(), rank);
      }
      frequencyCache.set(language, map);
    } catch (err) {
      console.warn(`[Vocabulary] Error loading frequency data for ${language}:`, err);
    } finally {
      loadPromises.delete(language);
    }
  })();

  loadPromises.set(language, promise);
  return promise;
}

/**
 * Look up a word's frequency tier from loaded data.
 * 1-500 → 1, 501-2000 → 2, 2001-5000 → 3, 5001+ → 4, not found → null.
 */
export function getFrequencyTier(word: string, language: string): 1 | 2 | 3 | 4 | null {
  const map = frequencyCache.get(language);
  if (!map) return null;
  const rank = map.get(word.toLowerCase());
  if (rank === undefined) return null;
  if (rank <= 500) return 1;
  if (rank <= 2000) return 2;
  if (rank <= 5000) return 3;
  return 4;
}

// ─── Familiarity ────────────────────────────────────────────────────

/**
 * Compute familiarity score from encounter signals + manual adjustment.
 * Formula: min(100, max(0, encounterCount*1 + lookupCount*5 + hoverCount*3 - correctionCount*3 + manualAdjustment))
 */
export function computeFamiliarity(entry: VocabEntry): number {
  const raw = entry.encounterCount * 1
    + entry.lookupCount * 5
    + entry.hoverCount * 3
    - entry.correctionCount * 3
    + (entry.manualAdjustment ?? 0);
  return Math.min(100, Math.max(0, raw));
}

// ─── Timestamp Aggregation ──────────────────────────────────────────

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

// ─── Retention Model ────────────────────────────────────────────────

/**
 * Compute retention probability R(t) for a vocabulary entry.
 *
 * Simplified two-axis formula:
 *   familiarity = computeFamiliarity(entry)
 *   S = BASE_STABILITY_MS * (1 + familiarity/10)^1.5
 *   elapsed = max(0, now - entry.lastSeen)
 *   R = e^(-elapsed / S)
 *
 * Returns 0 if the word has never been encountered or looked up.
 */
export function computeRetention(entry: VocabEntry, now: number): number {
  if (entry.encounterCount === 0 && entry.lookupCount === 0) return 0;

  const familiarity = computeFamiliarity(entry);
  const S = BASE_STABILITY_MS * Math.pow(1 + familiarity / 10, 1.5);
  const elapsed = Math.max(0, now - entry.lastSeen);
  const R = Math.exp(-elapsed / S);
  return Math.min(R, 1.0);
}

/**
 * Map retention probability to discrete display state.
 */
export function getRetentionState(R: number): KnowledgeState {
  if (R < 0.2) return 'unknown';
  if (R < 0.7) return 'recognized';
  return 'known';
}

// ─── Passive Path ───────────────────────────────────────────────────

/**
 * Check if an entry qualifies via the passive path:
 * zero lookups, zero hovers, has a frequency tier, and meets
 * the tier's encounter + session requirements.
 */
function qualifiesViaPassivePath(entry: VocabEntry): boolean {
  if (entry.lookupCount !== 0) return false;
  if (entry.hoverCount !== 0) return false;
  if (entry.frequencyTier === null) return false;

  const req = PASSIVE_PATH_REQUIREMENTS[entry.frequencyTier];
  if (entry.encounterCount < req.encounters) return false;
  if (entry.encounterTimestamps.length < req.sessions) return false;

  return true;
}

// ─── Knowledge State ────────────────────────────────────────────────

/**
 * Determine knowledge state using the two-axis model:
 *   - Compute familiarity and compare against tier threshold
 *   - Check passive path qualification
 *   - Compute retention R
 *
 * unknown:    familiarity below tier threshold AND not passive-path qualified
 * recognized: familiarity meets threshold OR passive-path qualified, but R < 0.7
 * known:      meets threshold (or passive path) AND R >= 0.7
 */
export function getKnowledgeState(entry: VocabEntry, now: number): KnowledgeState {
  const familiarity = computeFamiliarity(entry);
  const tier = entry.frequencyTier ?? 4;
  const threshold = TIER_THRESHOLDS[tier];
  const passiveQualified = qualifiesViaPassivePath(entry);
  const meetsThreshold = familiarity >= threshold;

  if (!meetsThreshold && !passiveQualified) return 'unknown';

  const R = computeRetention(entry, now);
  if (R < 0.7) return 'recognized';
  return 'known';
}

/**
 * Estimate knowledge state from encounter data.
 * Thin wrapper over getKnowledgeState with current time.
 */
export function estimateKnowledgeState(entry: VocabEntry): KnowledgeState {
  return getKnowledgeState(entry, Date.now());
}

// ─── Coverage ───────────────────────────────────────────────────────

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

// ─── Sentence Scaffolding ──────────────────────────────────────────

/**
 * Compute the fraction of unique tokens in a sentence that the learner knows.
 *
 * Uses scaffoldingCache (Map<tokenKey, boolean>) where true = known.
 * Tokens not in the cache are treated as unknown.
 * When skipSet is provided, tokens in the skip set are excluded from counting.
 * Returns 0-1: 1 means the learner knows every counted word.
 */
export function computeSentenceCoverage(
  tokens: string[],
  language: string,
  scaffoldingCache: Map<string, boolean>,
  skipSet?: Set<string>,
): number {
  if (tokens.length === 0) return 0;

  const unique = new Set(tokens.map(t => t.toLowerCase()));
  let knownCount = 0;
  let countedTokens = 0;

  for (const token of unique) {
    const key = `${token}_${language}`;

    if (skipSet && skipSet.has(key)) continue;

    countedTokens++;
    if (scaffoldingCache.get(key) === true) {
      knownCount++;
    }
  }

  if (countedTokens === 0) return 0;
  return knownCount / countedTokens;
}

// ─── Display Level ─────────────────────────────────────────────────

export type DisplayLevel = 1 | 2 | 3 | 4 | 5;

export const LEVEL_LABELS: Record<DisplayLevel, string> = {
  1: 'New',
  2: 'Seen',
  3: 'Learning',
  4: 'Familiar',
  5: 'Known',
};

/**
 * Map familiarity + retention directly to a user-facing 1-5 level.
 *
 *   1 (New)       — barely any engagement (fam < 5 and never looked up)
 *   2 (Seen)      — some passive exposure (fam < 20)
 *   3 (Learning)  — meaningful engagement but not solid yet (fam < 40, or retention fading)
 *   4 (Familiar)  — good familiarity, reasonable retention (fam < 60 or R < 0.7)
 *   5 (Known)     — strong familiarity and fresh retention (fam >= 60 and R >= 0.7)
 *
 * Passive path: high-frequency words seen across multiple sessions without any
 * lookups or hovers get a floor of level 4 (if R >= 0.7) or level 3 (if fading).
 * The learner never needed help — that's strong evidence of knowledge.
 */
export function computeDisplayLevel(entry: VocabEntry, now: number): DisplayLevel {
  const fam = computeFamiliarity(entry);
  const R = computeRetention(entry, now);

  // Passive path: common word, many sessions, never looked up or hovered.
  // Floor at level 4 (or 3 if retention is fading).
  if (qualifiesViaPassivePath(entry)) {
    if (R >= 0.7) return 4;
    if (R >= 0.2) return 3;
    // Very old passive word — still "Seen" at minimum
  }

  // Level 1: brand new, minimal engagement
  if (fam < 5 && entry.lookupCount === 0) return 1;

  // Level 2: some exposure but low familiarity
  if (fam < 20) return 2;

  // Level 3: meaningful engagement but retention is weak, or familiarity still building
  if (fam < 40 || R < 0.4) return 3;

  // Level 4: solid familiarity but retention not fully fresh
  if (fam < 60 || R < 0.7) return 4;

  // Level 5: high familiarity and strong retention
  return 5;
}
