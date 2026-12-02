const START_RE = /\*\*\* *START OF (THE|THIS) PROJECT GUTENBERG[^\n]*\*\*\*/i;
const END_RE = /\*\*\* *END OF (THE|THIS) PROJECT GUTENBERG[^\n]*\*\*\*/i;
const ROMAN_RE = /^[IVXLC]+\.?$/;
const DIALOGUE_START_RE = /^[—–\-«»"„“'‘]/;

function wordCount(s: string): number {
  return s.split(/\s+/).filter(Boolean).length;
}

function isHeading(p: string): boolean {
  if (ROMAN_RE.test(p)) return true;
  if (DIALOGUE_START_RE.test(p)) return false;
  if (p === p.toUpperCase() && /\p{L}/u.test(p)) return true;
  return wordCount(p) <= 4 && /^\p{Lu}/u.test(p);
}

export function cleanGutenbergText(raw: string, startMarker: string): string[] {
  const text = raw.replace(/\r\n/g, '\n');
  const startMatch = START_RE.exec(text);
  const endMatch = END_RE.exec(text);
  const body = text.slice(
    startMatch ? startMatch.index + startMatch[0].length : 0,
    endMatch ? endMatch.index : text.length,
  );

  const markerAt = body.indexOf(startMarker);
  if (markerAt < 0) throw new Error(`Start marker not found: "${startMarker}"`);
  const lineStart = body.lastIndexOf('\n', markerAt) + 1;

  return body
    .slice(lineStart)
    .split(/\n\s*\n/)
    .map(block => block.split('\n').map(l => l.trim()).join(' ').replace(/_/g, '').replace(/\s+/g, ' ').trim())
    .filter(p => p.length > 0)
    .filter(p => !p.startsWith('['))
    .filter(p => !isHeading(p));
}

export function takeExcerpt(paragraphs: string[], targetWords: number): string[] {
  const out: string[] = [];
  let words = 0;
  for (const p of paragraphs) {
    if (words >= targetWords) break;
    out.push(p);
    words += wordCount(p);
  }
  return out;
}
