/** Knowledge state for a vocabulary entry */
export type KnowledgeState = 'unknown' | 'learning' | 'known';

/** A vocabulary entry stored in IndexedDB (client-side) */
export interface VocabEntry {
  surfaceForm: string;
  language: string;
  lemma?: string;
  type: 'word' | 'expression';
  encounterCount: number;
  lookupCount: number;
  bookIds: string[];
  firstSeen: number; // timestamp
  lastSeen: number;  // timestamp
  lastLookup?: number;
  lastContext?: string; // sentence context, only for looked-up words
}
