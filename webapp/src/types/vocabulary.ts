export interface VocabEntry {
  surfaceForm: string;
  language: string;
  lemma?: string;
  type: 'word' | 'expression';
  // lookupCount: number;
  // firstSeen: number;
  // lastSeen: number;
  // lastLookup?: number;
  lastContext?: string;
  lastTranslation?: string;
}
