/** Knowledge state for a vocabulary entry */
export type KnowledgeState = 'unknown' | 'learning' | 'known';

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
}
