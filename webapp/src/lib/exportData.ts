import type { Book } from '@/types/book';
import type { VocabEntry } from '@/types/vocabulary';
import type { ParagraphTranslation, SentenceTranslation, SerializedAlignmentGroup } from '@/types/translation';

export interface ExportTranslationRecord {
  key: string; // Format: "bookId-paragraphIndex"
  data: ParagraphData;
}

/** ParagraphTranslation with alignments serialized for JSON (Maps → plain objects). */
export interface ParagraphData extends Omit<ParagraphTranslation, 'sentences'> {
  sentences: SentenceSerialized[];
}

interface SentenceSerialized extends Omit<SentenceTranslation, 'alignments'> {
  alignments: SerializedAlignmentGroup[] | null;
}

export interface ExportPayload {
  books: Book[];
  vocabulary: VocabEntry[];
  translations: ExportTranslationRecord[];
  exportedAt: string;
}

export interface ExportDataInput {
  books: Book[];
  vocabulary: VocabEntry[];
  translations: ExportTranslationRecord[];
}

/**
 * Convert Map-valued alignment pairInfo (structured-cloneable in IndexedDB but
 * serialized to `{}` by JSON.stringify) to plain records so exported JSON keeps
 * the graded alignment confidence data.
 */
export function serializeTranslation(translation: ExportTranslationRecord): ExportTranslationRecord {
  const { data } = translation;
  const sentences: SentenceSerialized[] = data.sentences.map((sentence) => {
    const alignments: SerializedAlignmentGroup[] | null =
      sentence.alignments?.map((group) => {
        if (group.pairInfo instanceof Map) {
          return { ...group, pairInfo: Object.fromEntries(group.pairInfo) };
        }
        return group;
      }) ?? null;
    return { ...sentence, alignments };
  });
  return { key: translation.key, data: { ...data, sentences } };
}

/**
 * Build the complete local export payload: all books, vocabulary and
 * translations from IndexedDB plus an ISO timestamp. Serializable so it can be
 * passed straight to JSON.stringify for blob download.
 */
export function buildExportPayload({ books, vocabulary, translations }: ExportDataInput): ExportPayload {
  return {
    books,
    vocabulary,
    translations: translations.map(serializeTranslation),
    exportedAt: new Date().toISOString(),
  };
}

/** `linea-export-YYYY-MM-DD.json` style filename for the export download. */
export function exportFilename(date: Date = new Date()): string {
  return `linea-export-${date.toISOString().split('T')[0]}.json`;
}

/** Trigger a client-side download of the given JSON data as a blob. */
export function downloadJson(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}