import type { Paragraph } from './book';
import type { GroupResponse } from './group';
import type { ChainResponse } from './chain';

export type SampleLang = 'nl' | 'de' | 'fr' | 'it' | 'es';

export interface SampleSource {
  lang: SampleLang;
  gutenbergId: number;
  title: string;
  author: string;
  /** Exact text at the start of the first paragraph of the excerpt. */
  startMarker: string;
}

export interface SampleBundle {
  version: 1;
  book: { id: string; title: string; author: string; sourceLanguage: SampleLang; source: string };
  paragraphs: Paragraph[];
  /** key: `${paragraphIndex}:${sentenceIndex}` */
  groupings: Record<string, GroupResponse>;
  /** key: `${paragraphIndex}:${sentenceIndex}:${cacheKey}` */
  chains: Record<string, ChainResponse>;
}
