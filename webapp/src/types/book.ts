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
}

export interface BookContent {
  bookId: string;
  paragraphs: Paragraph[];
}

export interface Paragraph {
  index: number;
  originalText: string;
  status: 'pending' | 'translating' | 'completed' | 'error';
}
