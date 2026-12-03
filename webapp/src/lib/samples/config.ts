import type { SampleLang, SampleSource } from '@/types/sample';

export const SAMPLE_VERSION = 1;
export const SAMPLE_TARGET_WORDS = 1300;

export const SAMPLE_SOURCES: SampleSource[] = [
  { lang: 'nl', gutenbergId: 15975, title: 'Camera Obscura', author: 'Hildebrand', startMarker: 'In het kleine stadje D----' },
  { lang: 'de', gutenbergId: 22367, title: 'Die Verwandlung', author: 'Franz Kafka', startMarker: 'Als Gregor Samsa eines Morgens' },
  { lang: 'fr', gutenbergId: 800, title: 'Le tour du monde en quatre-vingts jours', author: 'Jules Verne', startMarker: "En l'année 1872" },
  { lang: 'it', gutenbergId: 52484, title: 'Le avventure di Pinocchio', author: 'Carlo Collodi', startMarker: "— C'era una volta" },
  { lang: 'es', gutenbergId: 2000, title: 'Don Quijote', author: 'Miguel de Cervantes', startMarker: 'En un lugar de la Mancha' },
];

const PREFIX = 'sample-';

export function sampleBookId(lang: SampleLang): string {
  return `${PREFIX}${lang}`;
}

export function isSampleBookId(id: string): boolean {
  return sampleLangFromId(id) !== null;
}

export function sampleLangFromId(id: string): SampleLang | null {
  if (!id.startsWith(PREFIX)) return null;
  const lang = id.slice(PREFIX.length);
  return SAMPLE_SOURCES.some(s => s.lang === lang) ? (lang as SampleLang) : null;
}

export function sampleSource(lang: SampleLang): SampleSource {
  return SAMPLE_SOURCES.find(s => s.lang === lang)!;
}

export const GITHUB_URL = 'https://github.com/a-turcu/linea-reader';
