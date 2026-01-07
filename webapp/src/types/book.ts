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
