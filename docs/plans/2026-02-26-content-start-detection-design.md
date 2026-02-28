# Content Start Detection Design

## Problem

When users import an EPUB, auto-translation starts from page 1. But many books have front matter (title pages, copyright, dedications, Project Gutenberg boilerplate, editor prefaces) that isn't useful for language learning. Users waste translation API calls and see irrelevant content first.

## Solution

Detect where the main content begins using an LLM call at import time. Offer the user a skip prompt when they first open the book, and start auto-translation from the content start page.

## Approach: Always-LLM Detection

After EPUB parsing, send the first ~30 paragraphs (with their element types) and TOC labels to the LLM. The LLM identifies the paragraph index where main content begins.

**Why LLM over heuristics:**
- Consistently accurate across all book structures (professional EPUBs, Project Gutenberg, academic editions)
- Handles all languages without language-specific patterns
- Simpler code — one prompt vs complex heuristic engine
- Cost is negligible (~1k tokens per import, ~1s on Groq)
- Heuristics would still need LLM fallback for ~50% of cases

## Server Endpoint

```
POST /detect-content-start

Request:
{
  "paragraphs": [
    { "index": 0, "text": "Cover", "element_type": "heading" },
    { "index": 1, "text": "HERMAN KOCH", "element_type": "title" },
    { "index": 2, "text": "ISBN 978-...", "element_type": "metadata" },
    ...
  ],
  "toc_labels": ["HET DINER", "APERITIEF", "Eerste gang", ...]
}

Response:
{
  "content_start_index": 12,
  "label": "Aperitief"
}
```

- Sends first ~30 paragraphs with text + element_type
- Sends flattened TOC labels for structural context
- LLM returns the paragraph index of the first main content paragraph
- `label` is a human-readable description for the skip prompt

## Storage

Add `contentStartIndex?: number` to the `Book` type. Computed once at import time, persisted in IndexedDB and server DB.

## Import Flow Changes

After EPUB parsing, before background translation:

1. Collect first ~30 paragraphs (index, text, elementType) + TOC labels
2. Call `POST /detect-content-start`
3. Store result as `book.contentStartIndex`
4. Convert `contentStartIndex` to a page number using `calculatePages()`
5. Pass start page to `startBackgroundTranslation()` — translates 5 pages starting from content start

## Reader UX: Skip Prompt

When opening a book for the first time (`lastPage` is 0 or undefined) and `contentStartIndex` maps to page > 0:

- Show a banner: "This book's content starts on page X. Skip to it?" with [Skip] and [Dismiss] buttons
- **Skip**: navigates to the content start page
- **Dismiss**: stays on page 1, banner disappears
- Banner doesn't show on subsequent visits (user already has `lastPage` set)

## Client-Side Function

New function in `translationService.ts`:

```typescript
export async function detectContentStart(
  paragraphs: { index: number; text: string; elementType?: string }[],
  tocLabels: string[]
): Promise<{ contentStartIndex: number; label: string }>
```

## Background Translation Change

`startBackgroundTranslation` accepts optional `startPage`:

```typescript
startBackgroundTranslation(book, paragraphs, contentStartPage?)
```

Translates pages `startPage` through `startPage + 4` instead of always 0-4.

## Edge Cases

- **TXT files**: No TOC. Send just paragraphs — LLM can still identify content vs front matter.
- **No front matter** (`contentStartIndex === 0`): No skip prompt. Translates from page 1 as usual.
- **Server unavailable**: Fall back to current behavior. Detection is best-effort.
- **Short books** (< 30 paragraphs): Could skip detection entirely — little front matter to skip.
- **Re-import**: `contentStartIndex` recomputed.

## Files to Modify

- `server/server.py` — New `/detect-content-start` endpoint
- `webapp/src/types/book.ts` — Add `contentStartIndex` to `Book`
- `webapp/src/services/translationService.ts` — New `detectContentStart()` function
- `webapp/src/app/library/page.tsx` — Call detection during import, pass start page to translation
- `webapp/src/app/reader/components/Reader.tsx` — Skip prompt banner
- `webapp/src/lib/db.ts` — Persist `contentStartIndex`
