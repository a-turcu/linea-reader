export type ElementType =
  | 'paragraph'      // Normal prose
  | 'heading'        // Chapter titles, section headings
  | 'title'          // Book title, part titles
  | 'blockquote'     // Block quotes
  | 'list-item'      // List items
  | 'metadata';      // Author attribution, dates, copyright

export interface Book {
  id: string;
  title: string;
  author?: string;
  sourceLanguage: string;
  targetLanguage: string;
  createdAt: number;
  updatedAt: number;
  progress: number; // 0-1 reading progress
  paragraphCount: number;
  lastPage?: number; // Last viewed page index (for restoring position)
  translationHidden?: boolean; // Whether T4T translation column is hidden (for self-testing)
  format?: 'txt' | 'epub'; // File format
  coverImageUrl?: string; // Cover image data URL
  hash?: string; // Partial file hash for deduplication
  publisher?: string;
  description?: string;
  series?: string;
  seriesIndex?: number;
  subtitle?: string;
  contentStartIndex?: number; // Paragraph index where main content begins (skipping front matter)
  processing?: boolean; // True while post-import work (content detection + initial translation) is running
}

export interface TOCItem {
  id: number;
  label: string;
  href: string;
  subitems?: TOCItem[];
}

export interface BookContent {
  bookId: string;
  paragraphs: Paragraph[];
  toc?: TOCItem[];
}

export interface Paragraph {
  index: number;
  originalText: string;
  status: 'pending' | 'translating' | 'completed' | 'error';
  elementType?: ElementType; // Defaults to 'paragraph' if not set
  headingLevel?: number; // 1-6 for h1-h6 elements
}
