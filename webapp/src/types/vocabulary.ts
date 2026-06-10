export interface VocabEntry {
  id?: string;
  surfaceForm: string;
  language: string;
  lemma: string;
  type: 'word' | 'expression';
  translation: string;
  lastContext?: string;
  lookupCount?: number;
  firstSeen?: number;
  lastSeen?: number;
  lastLookup?: number;
}
