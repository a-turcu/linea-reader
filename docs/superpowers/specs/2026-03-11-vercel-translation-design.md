# Move LLM Translations to Vercel Functions

## Problem

Translation requests route through RunPod (serverless GPU), which has multi-second cold starts. The Groq LLM call is just an HTTP request — no GPU needed. Users wait unnecessarily for the RunPod instance to wake up.

## Architecture

```
FAST PATH (Vercel, ~200ms cold start):
  Client → Vercel API route /api/translate → Groq API → translations
  LLM handles sentence splitting + translation in one call.
  Vercel function tokenizes, returns response in existing format.

ALIGNMENT (RunPod, deferred, unchanged):
  Client → Vercel proxy /api/align-sentences → RunPod → SimAlign
  Uses original sentences + translations from the fast path.
  No changes to this flow.
```

The existing proxy route (`/api/[...path]/route.ts`) continues to handle `/align-sentences`, `/health`, and `/detect-content-start` via RunPod. A new dedicated route handles `/api/translate`.

## Decision: LLM Handles Sentence Splitting

Evaluated four approaches for sentence splitting without spaCy:

| Method | Abbreviations | Dialogue | Titles | Deterministic |
|--------|--------------|----------|--------|---------------|
| **Intl.Segmenter** | Terrible (splits on every Dr., Prof.) | Bad (splits quotes from attribution) | Same as spaCy | Yes |
| **sentencex** | Good (except French) | Good (except German, Spanish em-dash) | Splits numbered titles | Yes |
| **spaCy** (current) | Good | Good (orphan workarounds needed) | Splits numbered titles | Yes |
| **LLM** | Perfect | Perfect | Perfect | No (temp 0.1, very consistent) |

The LLM produces the highest quality splits with zero dependencies. The non-determinism tradeoff is acceptable: temperature 0.1 is very consistent, and re-translation simply replaces old data.

Test data: prose, abbreviations, dialogue (quotes, guillemets, em-dashes), ellipsis, and titles across Dutch, Italian, German, French, and Spanish. Results in `tests/sentence-splitting/`.

## Prompt

```
System:
You are a translator for language learning. Split the text into sentences and translate each.

Rules:
- Preserve source text exactly
- Translate naturally and idiomatically
- Keep dialogue with its attribution as one sentence
- Abbreviations (Dr., Prof., etc.) are not sentence boundaries
- Use straight quotes (' and ") in translations
- Translate faithfully including profanity and slang

Format:
1. [source] ||| [translation]
2. [source] ||| [translation]
```

```
User:
Translate this {LANGUAGE} to English:

{TEXT}
```

Groq parameters: `llama-3.3-70b-versatile`, temperature 0.1, max_completion_tokens 8192.

### Why `|||` Delimiter (Not JSON)

Literary text is 30-50% dialogue containing extensive quoting. JSON requires escaping every quote character inside strings — a single escaping failure makes the entire response unparseable (whole page lost). The `|||` delimiter:

- Never appears in literary text (standard MT research delimiter)
- No escaping needed — quotes, guillemets, em-dashes pass through cleanly
- Graceful degradation — if one line fails to parse, only that sentence is lost
- Tested at 100% parse success rate across 37 test cases, 98 sentences, 5 languages

## New Vercel API Route

**`webapp/src/app/api/translate/route.ts`**

Accepts `TranslateParagraphRequest`, returns `TranslateParagraphResponse` — same types the client already uses. The client changes only the URL path.

The route:
1. Authenticates via Supabase (reuse existing auth)
2. Checks rate limit + quota (reuse existing middleware)
3. Splits input text on `\n\n` to track paragraph boundaries
4. Sends all text to Groq in a single API call
5. Parses `|||`-delimited response into original/translation pairs
6. Normalizes quotes on both source and translation
7. Tokenizes both sides in JS
8. Maps sentences back to paragraphs positionally
9. Increments usage quota on success (`incrementUsage(userId)`)
10. Returns response with `t4t_alignments: null`

### Response Parsing

```js
const LINE_PATTERN = /^\d+\.\s*(.+?)\s*\|\|\|\s*(.+)$/;
```

Each line parsed independently. Failed lines are skipped and logged (graceful degradation).

### Tokenization (JS)

Port of the Python tokenizer:

```python
# Python (server.py)
re.findall(r"[\w'-]+", text, re.UNICODE)  # then strip quotes
```

```js
// JS equivalent
function tokenize(text) {
  const raw = text.match(/[\w'-]+/gu) || [];
  return raw
    .map(t => {
      const stripped = t.replace(/^['"]|['"]$/g, '');
      if (!stripped) return null;
      // Preserve short tokens (contractions: 's, 't, 'n) in original form
      return stripped.length >= 2 ? stripped : t;
    })
    .filter(t => t !== null);
}
```

Matches the Python tokenizer's contraction handling (Dutch `'s`, `'t`, `'n` are preserved with their leading apostrophe). Tokens are used by SimAlign during the alignment phase — exact parity with Python output is not required, but contraction handling affects alignment quality for Dutch.

### Quote Normalization

Port the full Python `normalize_quotes()` from server.py. The existing JS `normalizeQuotes` in `alignmentUtils.ts` is missing 4 characters vs the Python version (double-prime `\u2033`, reversed double-prime `\u2036`, CJK quotes `\u301D`, `\u301E`). Create a complete version for the Vercel route covering all characters from the Python implementation. Applied to both source and translation after parsing.

### Paragraph Boundary Preservation

The client joins paragraphs with `\n\n` and matches sentences back by position. The Vercel function:
1. Splits input on `\n\n` to count paragraphs
2. After LLM returns all sentences, assigns them back to paragraphs by matching source text against paragraph content
3. Returns sentences grouped correctly in the response

### Title/Heading Handling

No special handling needed. The client already detects headings via `elementTypeDetector.ts` and filters metadata via `shouldTranslate()`. The LLM naturally treats short headings as single sentences (confirmed by testing).

## Auth, Rate Limiting, Quota

Extract shared middleware from the existing proxy route into a reusable module:
- `getAuthenticatedUser(request)` — Supabase auth check
- `checkTranslationQuota(userId)` — quota enforcement
- `applyRateLimit(userId)` — Upstash rate limiting

Both `/api/translate` and `/api/[...path]` use the same functions.

## Environment Variables

Add to Vercel:
- `GROQ_API_KEY` — currently only in RunPod's `server/.env`

No other new env vars. `RUNPOD_API_URL`, `RUNPOD_API_KEY` stay for alignment proxy. All keys are server-side only, never exposed to the browser.

## Client Changes

**`translationService.ts`:**
- `translateParagraph()` / `translatePageFast()`: Change URL from `/api/translate-paragraph` to `/api/translate`
- Skip `mergeOrphanedPunctuationSentences()` when response comes from Vercel route (LLM doesn't produce orphaned punctuation). Keep it for RunPod fallback path.
- Everything else unchanged — same request type, same response type, same two-phase flow

**`alignTranslations()`**: No changes. Still sends tokens to `/api/align-sentences` (proxied to RunPod).

## Error Handling

- **Groq API failure**: Return 502 with error message
- **All lines fail to parse**: Return 502 — "Translation response could not be parsed"
- **Partial parse failure**: Return successful response with parsed sentences, log skipped lines
- **Timeout**: `export const maxDuration = 300` (Hobby plan max with Fluid Compute enabled)

## What Doesn't Change

- Alignment flow (RunPod `/align-sentences` via proxy)
- Two-phase translation (`translatePageFast()` → `alignTranslations()`)
- Batch translation (sequential page-by-page in `Reader.tsx`)
- Caching (IndexedDB + LRU store)
- Content start detection (RunPod `/detect-content-start`)
- Response types (`TranslateParagraphResponse`, `SentenceTranslation`)
- UI components

## Migration / Rollback

The proxy route continues to work. To roll back, change the URL path back to `/api/translate-paragraph`. No data migration — response format is identical.

## Cost

Vercel bills Active CPU only — I/O wait (Groq API response) is excluded. A translation call uses ~15ms of actual CPU (request parsing, response parsing, tokenization). Thousands of translations/month cost negligible Active CPU time.
