/**
 * Import error types for EPUB/TXT file imports
 */

export type ImportErrorCode =
  | 'EMPTY_FILE'       // File is empty
  | 'INVALID_FORMAT'   // Not EPUB/TXT
  | 'PARSE_ERROR'      // Failed to parse EPUB
  | 'DUPLICATE_BOOK'   // Already imported (same hash)
  | 'STORAGE_ERROR';   // IndexedDB error

/**
 * Custom error class for import failures with specific error codes.
 */
export class ImportError extends Error {
  code: ImportErrorCode;

  constructor(message: string, code: ImportErrorCode) {
    super(message);
    this.name = 'ImportError';
    this.code = code;
  }
}

/**
 * User-friendly messages for each error code.
 */
export const ERROR_MESSAGES: Record<ImportErrorCode, string> = {
  EMPTY_FILE: 'The file is empty.',
  INVALID_FORMAT: 'File format not supported. Please use EPUB, TXT, or PDF files.',
  PARSE_ERROR: 'Failed to parse the file. It may be corrupted.',
  DUPLICATE_BOOK: 'This book is already in your library.',
  STORAGE_ERROR: 'Failed to save the book. Please try again.',
};

/**
 * Get a user-friendly message for an ImportError.
 */
export function getErrorMessage(error: unknown): string {
  if (error instanceof ImportError) {
    return ERROR_MESSAGES[error.code];
  }
  if (error instanceof Error) {
    return error.message;
  }
  return 'An unknown error occurred.';
}
