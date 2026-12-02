import { storageService } from '@/lib/db';
import type { Book } from '@/types/book';
import type { SampleBundle, SampleLang } from '@/types/sample';
import { SAMPLE_SOURCES, SAMPLE_VERSION, sampleBookId, sampleLangFromId, sampleSource } from './config';

const DISMISSED_KEY = 'linea:dismissedSamples';

const bundleCache = new Map<SampleLang, Promise<SampleBundle>>();

export function __resetSampleCache(): void {
  bundleCache.clear();
}

export function sampleHash(lang: SampleLang): string {
  return `sample-${lang}-v${SAMPLE_VERSION}`;
}

export function loadSampleBundle(lang: SampleLang): Promise<SampleBundle> {
  let p = bundleCache.get(lang);
  if (!p) {
    p = fetch(`/samples/${lang}.json`).then(async r => {
      if (!r.ok) throw new Error(`Sample bundle ${lang} failed: HTTP ${r.status}`);
      return (await r.json()) as SampleBundle;
    });
    p.catch(() => bundleCache.delete(lang));
    bundleCache.set(lang, p);
  }
  return p;
}

function readDismissed(): string[] {
  try {
    return JSON.parse(localStorage.getItem(DISMISSED_KEY) ?? '[]');
  } catch {
    return [];
  }
}

function writeDismissed(ids: string[]): void {
  localStorage.setItem(DISMISSED_KEY, JSON.stringify(ids));
}

export function dismissSample(id: string): void {
  const ids = readDismissed();
  if (!ids.includes(id)) writeDismissed([...ids, id]);
}

function undismissSample(id: string): void {
  writeDismissed(readDismissed().filter(x => x !== id));
}

function sampleBookRecord(lang: SampleLang, paragraphCount = 0): Book {
  const src = sampleSource(lang);
  const now = Date.now();
  return {
    id: sampleBookId(lang),
    title: src.title,
    author: src.author,
    sourceLanguage: lang,
    targetLanguage: 'en',
    createdAt: now,
    updatedAt: now,
    progress: 0,
    paragraphCount,
    format: 'txt',
    hash: sampleHash(lang),
    isSample: true,
  };
}

/** Sample book rows that should be added to a library that currently holds `existing`. */
export function sampleBooksToSeed(existing: Book[]): Book[] {
  const have = new Set(existing.map(b => b.id));
  const dismissed = new Set(readDismissed());
  return SAMPLE_SOURCES
    .map(s => sampleBookRecord(s.lang))
    .filter(b => !have.has(b.id) && !dismissed.has(b.id));
}

/** Make sure a sample book's row and content exist locally. Used by the reader. */
export async function ensureSampleBook(id: string): Promise<void> {
  const lang = sampleLangFromId(id);
  if (!lang) return;
  undismissSample(id);

  const hash = sampleHash(lang);
  const [book, content] = await Promise.all([
    storageService.getBook(id),
    storageService.getBookContentByHash(hash),
  ]);
  if (book && content && book.paragraphCount > 0) return;

  const bundle = await loadSampleBundle(lang);
  if (!content) {
    await storageService.saveBookContentByHash(hash, { bookId: id, paragraphs: bundle.paragraphs });
  }
  if (!book) {
    await storageService.putBook(sampleBookRecord(lang, bundle.paragraphs.length));
  } else if (book.paragraphCount !== bundle.paragraphs.length) {
    await storageService.updateBook(id, { paragraphCount: bundle.paragraphs.length });
  }
}
