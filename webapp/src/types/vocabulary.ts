/** Knowledge state derived from familiarity + retention */
export type KnowledgeState = 'unknown' | 'recognized' | 'known';

/** A recorded interaction with a word — click-to-define or deliberate hover */
export interface VocabSighting {
  translation?: string;  // LLM definition (lookups only)
  context?: string;      // source sentence where the interaction happened
  timestamp: number;
  source: 'lookup' | 'hover';
}

/** A vocabulary entry stored in IndexedDB (client-side) */
export interface VocabEntry {
  surfaceForm: string;
  language: string;
  lemma?: string;
  type: 'word' | 'expression';
  encounterCount: number;
  encounterTimestamps: number[]; // last 10 SESSION timestamps (one per session, not per page)
  lookupCount: number;
  lookupTimestamps: number[];    // last 10 lookup timestamps
  hoverCount: number;
  hoverTimestamps: number[];     // last 10 hover timestamps
  bookIds: string[];
  firstSeen: number; // timestamp
  lastSeen: number;  // timestamp
  lastLookup?: number;
  lastContext?: string; // sentence context, only for looked-up words

  // Two-axis knowledge model fields
  correctionCount: number;                  // negative signals: help needed on a "known" word
  frequencyTier: 1 | 2 | 3 | 4 | null;    // from static frequency list, null = unranked

  // Manual adjustment and translation display
  manualAdjustment: number;                 // user promote/demote: added to familiarity formula
  lastTranslation?: string;                 // LLM definition (if looked up) or aligned translation
  sightings?: VocabSighting[];              // interaction history (lookups + hovers), max 10
}
