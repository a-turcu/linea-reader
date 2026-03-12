# Vercel Translation Migration — Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move LLM translations from RunPod to a Vercel serverless function, eliminating multi-second cold starts. The LLM handles both sentence splitting and translation in one call.

**Architecture:** New Vercel API route `/api/translate` calls Groq directly with a combined split+translate prompt using `|||` delimiters. Returns the same `TranslateParagraphResponse` format. Alignment stays on RunPod via existing proxy. Auth/rate-limit/quota reused from existing proxy route.

**Tech Stack:** Next.js API routes, Groq API (llama-3.3-70b-versatile), Vitest for tests.

**Spec:** `docs/superpowers/specs/2026-03-11-vercel-translation-design.md`

---

## File Structure

| Action | Path | Responsibility |
|--------|------|---------------|
| Create | `webapp/src/lib/translation/tokenizer.ts` | JS word tokenizer (port of Python) |
| Create | `webapp/src/lib/translation/groqTranslate.ts` | Groq API call, prompt, response parsing, paragraph mapping |
| Create | `webapp/src/app/api/translate/route.ts` | Vercel API route (auth, quota, calls groqTranslate) |
| Create | `webapp/src/lib/__tests__/tokenizer.test.ts` | Tokenizer tests |
| Create | `webapp/src/lib/__tests__/groqTranslate.test.ts` | Parsing + paragraph mapping tests |
| Modify | `webapp/src/lib/alignmentUtils.ts:132-136` | Add 4 missing chars to `normalizeQuotes` |
| Modify | `webapp/src/services/translationService.ts:127,146` | Point to new endpoint, conditional orphan merge |

---

## Task 1: JS Tokenizer

**Files:**
- Create: `webapp/src/lib/translation/tokenizer.ts`
- Create: `webapp/src/lib/__tests__/tokenizer.test.ts`

- [ ] **Step 1: Write the failing tests**

Create `webapp/src/lib/__tests__/tokenizer.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { tokenize } from '../translation/tokenizer'

describe('tokenize', () => {
  it('splits basic words', () => {
    expect(tokenize('Ik eet brood')).toEqual(['Ik', 'eet', 'brood'])
  })

  it('handles punctuation between words', () => {
    expect(tokenize('Hallo, wereld!')).toEqual(['Hallo', 'wereld'])
  })

  it('preserves Dutch contractions', () => {
    // 's, 't, 'n are common Dutch contractions — keep leading apostrophe
    expect(tokenize("'s morgens ging 't regenen")).toEqual(["'s", 'morgens', 'ging', "'t", 'regenen'])
  })

  it('preserves internal apostrophes', () => {
    expect(tokenize("don't can't")).toEqual(["don't", "can't"])
  })

  it('strips surrounding quotes from words', () => {
    expect(tokenize('"hello" \'world\'')).toEqual(['hello', 'world'])
  })

  it('drops pure-quote tokens', () => {
    expect(tokenize('" \' "')).toEqual([])
  })

  it('handles hyphenated words', () => {
    expect(tokenize('well-known')).toEqual(['well-known'])
  })

  it('handles Unicode letters', () => {
    expect(tokenize('café résumé naïve')).toEqual(['café', 'résumé', 'naïve'])
  })

  it('handles German umlauts and ß', () => {
    expect(tokenize('Straße über Brücke')).toEqual(['Straße', 'über', 'Brücke'])
  })

  it('handles empty input', () => {
    expect(tokenize('')).toEqual([])
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd webapp && npx vitest run src/lib/__tests__/tokenizer.test.ts`
Expected: FAIL — module not found

- [ ] **Step 3: Implement tokenizer**

Create `webapp/src/lib/translation/tokenizer.ts`:

```ts
/**
 * Unicode-aware word tokenizer.
 * Port of Python: re.findall(r"[\w'-]+", text, re.UNICODE)
 * Strips leading/trailing quotes but preserves short contractions ('s, 't, 'n).
 */
export function tokenize(text: string): string[] {
  const raw = text.match(/[\w'-]+/gu) || [];
  return raw
    .map(t => {
      const stripped = t.replace(/^['"]+|['"]+$/g, '');
      if (!stripped) return null;
      // Preserve short tokens in original form (contractions: 's, 't, 'n)
      return stripped.length >= 2 ? stripped : t;
    })
    .filter((t): t is string => t !== null);
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd webapp && npx vitest run src/lib/__tests__/tokenizer.test.ts`
Expected: All PASS

- [ ] **Step 5: Commit**

```bash
git add webapp/src/lib/translation/tokenizer.ts webapp/src/lib/__tests__/tokenizer.test.ts
git commit -m "feat: add JS word tokenizer for Vercel translation route"
```

---

## Task 2: Extend normalizeQuotes

**Files:**
- Modify: `webapp/src/lib/alignmentUtils.ts:132-136`
- Modify: `webapp/src/lib/__tests__/alignmentUtils.test.ts`

- [ ] **Step 1: Add test for missing characters**

Add to existing `normalizeQuotes` describe block in `webapp/src/lib/__tests__/alignmentUtils.test.ts`:

```ts
  it('normalizes double prime and CJK quotes to ASCII double quote', () => {
    // \u2033 double prime, \u2036 reversed double prime
    // \u301D reversed double prime quotation mark, \u301E double prime quotation mark
    expect(normalizeQuotes('\u2033hello\u2036')).toBe('"hello"')
    expect(normalizeQuotes('\u301Dhello\u301E')).toBe('"hello"')
  })
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd webapp && npx vitest run src/lib/__tests__/alignmentUtils.test.ts`
Expected: FAIL on the new test

- [ ] **Step 3: Add missing characters**

In `webapp/src/lib/alignmentUtils.ts`, change line 135:

```ts
// Before:
.replace(/[\u201C\u201D\u201E\u201F\u00AB\u00BB]/g, '"');

// After:
.replace(/[\u201C\u201D\u201E\u201F\u00AB\u00BB\u2033\u2036\u301D\u301E]/g, '"');
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd webapp && npx vitest run src/lib/__tests__/alignmentUtils.test.ts`
Expected: All PASS

- [ ] **Step 5: Commit**

```bash
git add webapp/src/lib/alignmentUtils.ts webapp/src/lib/__tests__/alignmentUtils.test.ts
git commit -m "fix: add missing quote chars to normalizeQuotes for Python parity"
```

---

## Task 3: Groq Translation Module

Core logic: prompt construction, Groq API call, response parsing, paragraph-sentence mapping. Separated from the route so it can be tested without HTTP/auth concerns.

**Files:**
- Create: `webapp/src/lib/translation/groqTranslate.ts`
- Create: `webapp/src/lib/__tests__/groqTranslate.test.ts`

- [ ] **Step 1: Write parsing tests**

Create `webapp/src/lib/__tests__/groqTranslate.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { parseTranslationResponse, mapSentencesToParagraphs } from '../translation/groqTranslate'

describe('parseTranslationResponse', () => {
  it('parses pipe-delimited lines', () => {
    const raw = '1. Ik eet brood. ||| I eat bread.\n2. Het is lekker. ||| It is tasty.';
    const result = parseTranslationResponse(raw);
    expect(result).toEqual([
      { original: 'Ik eet brood.', translation: 'I eat bread.' },
      { original: 'Het is lekker.', translation: 'It is tasty.' },
    ]);
  })

  it('handles quotes in text without breaking', () => {
    const raw = '1. "Waar ga je heen?" vroeg ze. ||| "Where are you going?" she asked.';
    const result = parseTranslationResponse(raw);
    expect(result).toHaveLength(1);
    expect(result[0].original).toBe('"Waar ga je heen?" vroeg ze.');
  })

  it('handles guillemets', () => {
    const raw = '1. «Bonjour» dit-il. ||| "Hello" he said.';
    const result = parseTranslationResponse(raw);
    expect(result).toHaveLength(1);
    expect(result[0].original).toBe('«Bonjour» dit-il.');
  })

  it('handles em-dashes in Spanish dialogue', () => {
    const raw = '1. —¿Adónde vas? —preguntó ella. ||| "Where are you going?" she asked.';
    const result = parseTranslationResponse(raw);
    expect(result).toHaveLength(1);
    expect(result[0].original).toBe('—¿Adónde vas? —preguntó ella.');
  })

  it('skips blank lines', () => {
    const raw = '1. Hello. ||| Hola.\n\n2. World. ||| Mundo.';
    const result = parseTranslationResponse(raw);
    expect(result).toHaveLength(2);
  })

  it('skips unparseable lines gracefully', () => {
    const raw = '1. Good line. ||| Bonne ligne.\nBAD LINE\n2. Also good. ||| Aussi bon.';
    const result = parseTranslationResponse(raw);
    expect(result).toHaveLength(2);
  })

  it('returns empty array for empty input', () => {
    expect(parseTranslationResponse('')).toEqual([]);
  })
})

describe('mapSentencesToParagraphs', () => {
  it('maps sentences to single paragraph', () => {
    const paragraphs = [{ index: 0, text: 'Ik eet brood. Het is lekker.' }];
    const sentences = [
      { original: 'Ik eet brood.', translation: 'I eat bread.' },
      { original: 'Het is lekker.', translation: 'It is tasty.' },
    ];
    const result = mapSentencesToParagraphs(sentences, paragraphs);
    expect(result.get(0)!.sentences).toHaveLength(2);
  })

  it('maps sentences across multiple paragraphs', () => {
    const paragraphs = [
      { index: 0, text: 'Zin een.' },
      { index: 1, text: 'Zin twee.' },
    ];
    const sentences = [
      { original: 'Zin een.', translation: 'Sentence one.' },
      { original: 'Zin twee.', translation: 'Sentence two.' },
    ];
    const result = mapSentencesToParagraphs(sentences, paragraphs);
    expect(result.get(0)!.sentences).toHaveLength(1);
    expect(result.get(1)!.sentences).toHaveLength(1);
  })

  it('handles paragraph with multiple sentences', () => {
    const paragraphs = [
      { index: 0, text: 'Eerste. Tweede.' },
      { index: 1, text: 'Derde.' },
    ];
    const sentences = [
      { original: 'Eerste.', translation: 'First.' },
      { original: 'Tweede.', translation: 'Second.' },
      { original: 'Derde.', translation: 'Third.' },
    ];
    const result = mapSentencesToParagraphs(sentences, paragraphs);
    expect(result.get(0)!.sentences).toHaveLength(2);
    expect(result.get(1)!.sentences).toHaveLength(1);
  })

  it('handles quote-normalized matching', () => {
    // Source has curly quotes, LLM returns straight quotes
    const paragraphs = [{ index: 0, text: '\u201CHallo\u201D zei hij.' }];
    const sentences = [
      { original: '"Hallo" zei hij.', translation: '"Hello" he said.' },
    ];
    const result = mapSentencesToParagraphs(sentences, paragraphs);
    expect(result.get(0)!.sentences).toHaveLength(1);
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd webapp && npx vitest run src/lib/__tests__/groqTranslate.test.ts`
Expected: FAIL — module not found

- [ ] **Step 3: Implement groqTranslate module**

Create `webapp/src/lib/translation/groqTranslate.ts`:

```ts
import { normalizeQuotes } from '@/lib/alignmentUtils';
import { tokenize } from './tokenizer';
import type { TranslateParagraphResponse } from '@/types/translation';

const SUPPORTED_LANG_NAMES: Record<string, string> = {
  nl: 'Dutch', it: 'Italian', de: 'German', fr: 'French', es: 'Spanish',
};

const SYSTEM_PROMPT = `You are a translator for language learning. Split the text into sentences and translate each.

Rules:
- Preserve source text exactly
- Translate naturally and idiomatically
- Keep dialogue with its attribution as one sentence
- Abbreviations (Dr., Prof., etc.) are not sentence boundaries
- Use straight quotes (' and ") in translations
- Translate faithfully including profanity and slang

Format:
1. [source] ||| [translation]
2. [source] ||| [translation]`;

const LINE_PATTERN = /^\d+\.\s*(.+?)\s*\|\|\|\s*(.+)$/;

interface ParsedSentence {
  original: string;
  translation: string;
}

/**
 * Parse the LLM's pipe-delimited response into sentence pairs.
 */
export function parseTranslationResponse(raw: string): ParsedSentence[] {
  if (!raw.trim()) return [];

  const results: ParsedSentence[] = [];
  for (const line of raw.split('\n')) {
    const match = line.match(LINE_PATTERN);
    if (match) {
      results.push({
        original: match[1].trim(),
        translation: match[2].trim(),
      });
    }
  }
  return results;
}

/**
 * Map parsed sentences back to their source paragraphs using text matching.
 * Normalizes quotes for matching (LLM may normalize curly→straight).
 */
export function mapSentencesToParagraphs(
  sentences: ParsedSentence[],
  paragraphs: { index: number; text: string }[]
): Map<number, { sentences: Array<{ original: string; t4t: string; srcTokens: string[]; t4tTokens: string[]; t4tAlignments: null }> }> {
  // Build normalized paragraph text with ranges
  const normalizedParas = paragraphs.map(p => ({
    index: p.index,
    text: normalizeQuotes(p.text),
  }));

  const result = new Map<number, { sentences: Array<{ original: string; t4t: string; srcTokens: string[]; t4tTokens: string[]; t4tAlignments: null }> }>();
  for (const p of paragraphs) {
    result.set(p.index, { sentences: [] });
  }

  // Build combined text and paragraph ranges (matching translationService.ts logic)
  let combined = '';
  const ranges: { index: number; start: number; end: number }[] = [];
  for (let i = 0; i < normalizedParas.length; i++) {
    const start = combined.length;
    combined += normalizedParas[i].text;
    ranges.push({ index: normalizedParas[i].index, start, end: combined.length });
    if (i < normalizedParas.length - 1) combined += '\n\n';
  }

  let searchPos = 0;
  for (const sent of sentences) {
    const normalizedOriginal = normalizeQuotes(sent.original);
    const pos = combined.indexOf(normalizedOriginal, searchPos);
    if (pos === -1) continue;

    searchPos = pos + normalizedOriginal.length;

    // Find containing paragraph
    for (const range of ranges) {
      if (pos >= range.start && pos < range.end) {
        const normalizedOrig = normalizeQuotes(sent.original);
        const normalizedTrans = normalizeQuotes(sent.translation);
        result.get(range.index)!.sentences.push({
          original: normalizedOrig,
          t4t: normalizedTrans,
          srcTokens: tokenize(normalizedOrig),
          t4tTokens: tokenize(normalizedTrans),
          t4tAlignments: null,
        });
        break;
      }
    }
  }

  return result;
}

/**
 * Call Groq API to split and translate text.
 * Returns the raw response content string.
 */
export async function callGroqTranslate(
  text: string,
  sourceLang: string,
  targetLang: string
): Promise<string> {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    throw new Error('GROQ_API_KEY not configured');
  }

  const langName = SUPPORTED_LANG_NAMES[sourceLang] || sourceLang;
  const targetName = SUPPORTED_LANG_NAMES[targetLang] || targetLang;

  const resp = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'llama-3.3-70b-versatile',
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: `Translate this ${langName} to ${targetName}:\n\n${text}` },
      ],
      temperature: 0.1,
      max_completion_tokens: 8192,
    }),
  });

  if (!resp.ok) {
    const err = await resp.text();
    throw new Error(`Groq API error ${resp.status}: ${err}`);
  }

  const data = await resp.json();
  return data.choices[0].message.content;
}

/**
 * Full translation pipeline: call Groq, parse response, map to paragraphs.
 * Returns a TranslateParagraphResponse matching the existing API format.
 */
export async function translateWithGroq(
  text: string,
  sourceLang: string,
  targetLang: string
): Promise<TranslateParagraphResponse> {
  const startTime = performance.now();

  // Split into paragraphs for mapping
  const paragraphTexts = text.split('\n\n').filter(p => p.trim());
  const paragraphs = paragraphTexts.map((text, i) => ({ index: i, text }));

  // Call Groq
  const llmStart = performance.now();
  const rawResponse = await callGroqTranslate(text, sourceLang, targetLang);
  const llmMs = performance.now() - llmStart;

  // Parse response
  const parsed = parseTranslationResponse(rawResponse);
  if (parsed.length === 0) {
    throw new Error('Translation response could not be parsed');
  }

  // Map to paragraphs
  const mapped = mapSentencesToParagraphs(parsed, paragraphs);

  // Flatten into response format
  const allSentences: TranslateParagraphResponse['sentences'] = [];
  for (const para of paragraphs) {
    const paraSentences = mapped.get(para.index);
    if (paraSentences) {
      for (const s of paraSentences.sentences) {
        allSentences.push({
          original: s.original,
          t4t: s.t4t,
          src_tokens: s.srcTokens,
          t4t_tokens: s.t4tTokens,
          t4t_alignments: null,
        });
      }
    }
  }

  const totalMs = performance.now() - startTime;

  return {
    sentences: allSentences,
    timing: {
      llm_ms: Math.round(llmMs),
      alignment_ms: 0,
      sentence_split_ms: 0,
      total_ms: Math.round(totalMs),
    },
  };
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd webapp && npx vitest run src/lib/__tests__/groqTranslate.test.ts`
Expected: All PASS (tests only cover parsing + mapping, not the API call)

- [ ] **Step 5: Commit**

```bash
git add webapp/src/lib/translation/groqTranslate.ts webapp/src/lib/__tests__/groqTranslate.test.ts
git commit -m "feat: add Groq translation module with parsing and paragraph mapping"
```

---

## Task 4: Vercel API Route

**Files:**
- Create: `webapp/src/app/api/translate/route.ts`

> **Note:** The spec suggests extracting shared auth/quota/rate-limit middleware. For now, the route inlines these calls (same as the proxy route). This is acceptable — only two routes use them, and premature abstraction adds complexity. Extract if a third route needs the same pattern.

- [ ] **Step 1: Create the route**

Create `webapp/src/app/api/translate/route.ts`:

```ts
import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { translationRateLimit } from '@/lib/rateLimit';
import { checkQuota, incrementUsage } from '@/lib/quota';
import { hasActiveSubscription } from '@/lib/db/subscription-actions';
import { translateWithGroq } from '@/lib/translation/groqTranslate';

export const maxDuration = 300;

export async function POST(request: NextRequest) {
  // Auth check
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // Rate limit
  const { success, remaining, reset } = await translationRateLimit.limit(user.id);
  if (!success) {
    return NextResponse.json(
      { error: 'Rate limit exceeded. Try again later.' },
      {
        status: 429,
        headers: {
          'X-RateLimit-Remaining': remaining.toString(),
          'X-RateLimit-Reset': reset.toString(),
        },
      }
    );
  }

  // Quota check
  const isPro = await hasActiveSubscription(user.id);
  const quota = await checkQuota(user.id, isPro);
  if (!quota.allowed) {
    return NextResponse.json(
      {
        error: 'Monthly translation limit reached',
        quota: { used: quota.used, limit: quota.limit },
      },
      {
        status: 403,
        headers: {
          'X-Quota-Used': quota.used.toString(),
          'X-Quota-Limit': quota.limit.toString(),
        },
      }
    );
  }

  try {
    const body = await request.json();
    const { text, source_lang, target_lang, book_title, page_number } = body;

    if (!text || !source_lang || !target_lang) {
      return NextResponse.json(
        { error: 'Missing required fields: text, source_lang, target_lang' },
        { status: 400 }
      );
    }

    const logContext = book_title ? ` [${book_title} p${page_number}]` : '';
    console.log(`Translating ${source_lang}→${target_lang}${logContext} (${text.length} chars)`);

    const result = await translateWithGroq(text, source_lang, target_lang);

    // Increment quota (fire-and-forget)
    incrementUsage(user.id).catch(err =>
      console.error('Failed to increment quota:', err)
    );

    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('Translation error:', message);
    return NextResponse.json(
      { error: `Translation failed: ${message}` },
      { status: 502 }
    );
  }
}
```

- [ ] **Step 2: Commit**

```bash
git add webapp/src/app/api/translate/route.ts
git commit -m "feat: add Vercel translation API route with auth/quota/rate-limiting"
```

---

## Task 5: Client Changes

Both `translatePage()` and `translatePageFast()` call `translateParagraph()` internally, so changing the URL there switches both paths to the Vercel route. The spaCy-specific workarounds in `matchSentencesToParagraphs()` (trailing quote repair, NFC normalization) are safe to keep — they fire only on edge conditions the LLM does not produce.

**Files:**
- Modify: `webapp/src/services/translationService.ts`

- [ ] **Step 1: Point translateParagraph to new endpoint**

In `webapp/src/services/translationService.ts`, change `translateParagraph()` (around line 127):

```ts
// Before:
const response = await fetch(`${API_BASE}/translate-paragraph`, {

// After:
const response = await fetch(`${API_BASE}/translate`, {
```

- [ ] **Step 2: Make orphan merge conditional**

In `translateParagraph()` (around line 146), the orphan merge is only needed for RunPod responses. Since we're switching fully to the Vercel route, remove the call:

```ts
// Before:
const fixedSentences = mergeOrphanedPunctuationSentences(data.sentences);

// After:
const fixedSentences = data.sentences;
```

- [ ] **Step 3: Fix alignedAt to check actual response, not skipAlignment param**

In `translateParagraph()` (around line 165-168), `alignedAt` is set based on the `skipAlignment` parameter. But the Vercel route always returns `t4t_alignments: null` — so `alignedAt` would be set even though no alignments exist. Fix to check actual response content:

```ts
// Before:
  // Set alignedAt if we have alignments
  if (!skipAlignment) {
    result.alignedAt = Date.now();
  }

// After:
  // Set alignedAt only if alignments are actually present in the response
  const hasAlignments = sentences.some(s => s.t4tAlignments !== null);
  if (hasAlignments) {
    result.alignedAt = Date.now();
  }
```

- [ ] **Step 4: Run existing tests**

Run: `cd webapp && npx vitest run`
Expected: All existing tests pass (no test coverage for translateParagraph since it's an API call)

- [ ] **Step 5: Commit**

```bash
git add webapp/src/services/translationService.ts
git commit -m "feat: switch translation client to Vercel route, fix alignedAt check"
```

---

## Task 6: Manual Integration Test

- [ ] **Step 1: Add GROQ_API_KEY to local env**

Add to `webapp/.env.local`:
```
GROQ_API_KEY=<key from server/.env>
```

- [ ] **Step 2: Start dev server**

Run: `cd webapp && npm run dev`

- [ ] **Step 3: Test translation**

Open the app, import a book, navigate to an untranslated page, and trigger translation. Verify:
- Translation appears without multi-second cold start delay
- Sentences are correctly split (check dialogue, abbreviations)
- Sentences map to correct paragraphs
- Two-phase flow works: translations appear first, then word hover highlights appear after alignment completes
- Rate limiting and quota still work (check response headers)

- [ ] **Step 4: Test edge cases**

- Page with dialogue (quotes, guillemets)
- Page with abbreviations (Dr., Prof.)
- Page with headings/titles
- Batch translation (translate 5+ pages)

- [ ] **Step 5: Add GROQ_API_KEY to Vercel**

In Vercel dashboard → Settings → Environment Variables, add `GROQ_API_KEY`.

- [ ] **Step 6: Commit any fixes from testing**

```bash
git add -u
git commit -m "fix: adjustments from integration testing"
```
