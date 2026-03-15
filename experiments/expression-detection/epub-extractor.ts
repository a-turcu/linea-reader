import { execSync } from 'child_process';
import { mkdtempSync, rmSync, readFileSync, readdirSync, existsSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { tokenize } from './tokenizer';
import type { ExtractedSentence } from './types';

/** Resolve the data/ directory (gitignored, only exists in main repo) */
export const DATA_DIR = (() => {
  const candidates = [
    '/home/alex/projects/reader/data',
    join(__dirname, '../../data'),
  ];
  for (const d of candidates) {
    if (existsSync(d)) return d;
  }
  throw new Error('data/ directory not found. EPUBs must exist at /home/alex/projects/reader/data/');
})();

const LANG_MAP: Record<string, string> = {
  'Oorlogswinter': 'nl',
  'Het Diner': 'nl',
  'Camera Obscura': 'nl',
  'I promessi sposi': 'it',
  'Die Verwandlung': 'de',
  'Le tour du monde': 'fr',
  'El sombrero': 'es',
};

function detectLang(filename: string): string {
  for (const [key, lang] of Object.entries(LANG_MAP)) {
    if (filename.includes(key)) return lang;
  }
  return 'unknown';
}

function extractTextFromHtml(html: string): string[] {
  const paragraphs: string[] = [];
  // Match <p>...</p> content, handling nested tags
  const pRegex = /<p[^>]*>([\s\S]*?)<\/p>/gi;
  let match;
  while ((match = pRegex.exec(html)) !== null) {
    // Strip HTML tags, decode basic entities, normalize whitespace
    const text = match[1]
      .replace(/<[^>]+>/g, '')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&nbsp;/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (text.length > 10) { // skip very short paragraphs
      paragraphs.push(text);
    }
  }
  return paragraphs;
}

export function extractSentencesFromEpub(epubPath: string): ExtractedSentence[] {
  const filename = epubPath.split('/').pop() || '';
  const lang = detectLang(filename);
  const bookTitle = filename.replace('.epub', '');

  // Extract EPUB to temp dir
  const tempDir = mkdtempSync(join(tmpdir(), 'epub-'));
  try {
    execSync(`unzip -o -q "${epubPath}" -d "${tempDir}"`);

    // Find all HTML/XHTML files
    const htmlFiles: string[] = [];
    function findHtml(dir: string) {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const fullPath = join(dir, entry.name);
        if (entry.isDirectory()) findHtml(fullPath);
        else if (/\.(html?|xhtml)$/i.test(entry.name)) htmlFiles.push(fullPath);
      }
    }
    findHtml(tempDir);

    // Extract paragraphs from all HTML files
    const sentences: ExtractedSentence[] = [];
    for (const htmlFile of htmlFiles.sort()) {
      const html = readFileSync(htmlFile, 'utf-8');
      const paragraphs = extractTextFromHtml(html);
      for (let i = 0; i < paragraphs.length; i++) {
        const text = paragraphs[i];
        const tokens = tokenize(text);
        if (tokens.length >= 3 && tokens.length <= 50) { // reasonable sentence length
          sentences.push({
            bookTitle,
            lang,
            text,
            tokens,
            paragraphIndex: sentences.length,
          });
        }
      }
    }

    return sentences;
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
}
