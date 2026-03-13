const SYSTEM_PROMPT = `You analyze the beginning of a book to find where the main content starts.

You are given:
1. Paragraphs from the book (headings only, or first ~80 paragraphs), each with an index, text, and element type
2. The book's table of contents labels (if available)

NOTE: Paragraph indices may have gaps — this is normal. Look at ALL paragraphs provided.

Your job: identify the paragraph index where the MAIN CONTENT begins.

SKIP front matter like:
- Title pages, half-title pages, copyright notices, ISBN numbers
- Dedications, epigraphs, tables of contents
- Editor prefaces, scholarly essays, critical introductions
- Project Gutenberg boilerplate/license text
- "Other books by this author" pages

The main content is typically:
- The first chapter (e.g. "Chapter 1", "Capitolo I", "Hoofdstuk 1", "Chapitre I")
- Or the author's own introduction/preface to the narrative (e.g. "Introduzione", "Voorwoord")

When a table of contents is provided, use it to distinguish the actual book's chapters from front matter sections. The first TOC entry that is clearly a chapter or the author's introduction marks the start.

Use the ACTUAL text from the paragraphs as the label — do NOT invent text.

Respond with ONLY a JSON object:
{"index": <paragraph_index>, "label": "<exact text from that paragraph>"}`;

import type { GroqUsage } from '@/types/translation';

const DETECT_MODEL = 'llama-3.3-70b-versatile';

interface ContentParagraph {
  index: number;
  text: string;
  element_type: string;
}

export interface DetectContentStartRequest {
  paragraphs: ContentParagraph[];
  toc_labels: string[];
}

export interface DetectContentStartResponse {
  content_start_index: number;
  label: string;
  usage?: GroqUsage;
}

/**
 * Normalize text for fuzzy matching: lowercase, trim, strip leading/trailing
 * punctuation and quotes.
 */
function normalize(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/^[\s\p{P}]+|[\s\p{P}]+$/gu, '');
}

/**
 * Try to deterministically match the first heading paragraph that corresponds
 * to a TOC label. This avoids LLM hallucinations for books with well-structured
 * TOCs and heading elements.
 */
function tryDeterministicMatch(
  paragraphs: ContentParagraph[],
  tocLabels: string[]
): DetectContentStartResponse | null {
  if (tocLabels.length === 0 || paragraphs.length === 0) return null;

  const normalizedToc = tocLabels.map(normalize).filter(l => l.length > 0);
  if (normalizedToc.length === 0) return null;

  // Find the first heading whose text matches a TOC label
  for (const p of paragraphs) {
    if (p.element_type !== 'heading' && p.element_type !== 'title') continue;
    const norm = normalize(p.text);
    if (norm.length === 0) continue;

    for (const tocNorm of normalizedToc) {
      if (norm === tocNorm || tocNorm.includes(norm) || norm.includes(tocNorm)) {
        console.log(`[ContentStart] Deterministic match: paragraph ${p.index} "${p.text}" ↔ TOC "${tocLabels[normalizedToc.indexOf(tocNorm)]}"`);
        return { content_start_index: p.index, label: p.text };
      }
    }
  }

  return null;
}

/**
 * Call Groq LLM to detect where main content begins in a book.
 * First tries deterministic TOC matching; falls back to LLM.
 * Returns index 0 with empty label on any failure (graceful fallback).
 */
export async function detectContentStartWithGroq(
  request: DetectContentStartRequest
): Promise<DetectContentStartResponse> {
  const defaultResponse: DetectContentStartResponse = { content_start_index: 0, label: '' };

  if (!request.paragraphs.length) {
    return defaultResponse;
  }

  // Try deterministic matching first (fast, no API call)
  const deterministicResult = tryDeterministicMatch(request.paragraphs, request.toc_labels);
  if (deterministicResult) {
    return deterministicResult;
  }

  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    throw new Error('GROQ_API_KEY not configured');
  }

  // Cap paragraphs to avoid oversized prompts
  const paragraphs = request.paragraphs.slice(0, 50);

  // Format paragraphs for the prompt
  const paragraphsText = paragraphs
    .map(p => `[${p.index}] (${p.element_type}) ${p.text}`)
    .join('\n');

  const tocText = request.toc_labels.length
    ? request.toc_labels.join(', ')
    : '(no table of contents)';

  const userMessage = `Here are the first paragraphs of a book:

${paragraphsText}

Table of contents: ${tocText}

Which paragraph index marks the start of the main content?`;

  const resp = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: DETECT_MODEL,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: userMessage },
      ],
      max_completion_tokens: 100,
      temperature: 0.0,
      response_format: { type: 'json_object' },
    }),
  });

  if (!resp.ok) {
    const err = await resp.text();
    throw new Error(`Groq API error ${resp.status}: ${err}`);
  }

  const data = await resp.json();
  const rawContent = data.choices?.[0]?.message?.content;
  if (!rawContent) {
    return defaultResponse;
  }

  const usage: GroqUsage = {
    promptTokens: data.usage?.prompt_tokens ?? 0,
    completionTokens: data.usage?.completion_tokens ?? 0,
    totalTokens: data.usage?.total_tokens ?? 0,
    model: DETECT_MODEL,
  };

  let parsed;
  try {
    parsed = JSON.parse(rawContent.trim());
  } catch {
    console.warn('Failed to parse content-start LLM response:', rawContent);
    return { ...defaultResponse, usage };
  }

  let index = Number(parsed.index ?? 0);
  let label = String(parsed.label ?? '');

  // Validate index is within range
  const maxIndex = Math.max(...paragraphs.map(p => p.index));
  if (index < 0 || index > maxIndex) {
    index = 0;
    label = '';
  }

  return { content_start_index: index, label, usage };
}
