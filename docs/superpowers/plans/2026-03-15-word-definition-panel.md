# Word Definition Panel Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add click-to-define — clicking a word in source text opens a side panel with a structured LLM-generated definition (examples, synonyms for words; meaning, examples, similar expressions for idioms).

**Architecture:** New `/api/define` endpoint calls Groq gpt-oss-120b with word/expression prompts. A Zustand store manages panel state. A `DefinitionPanel` component slides in from the right. Click handlers added to `AlignedSentence` and `InterlinearSentence`.

**Tech Stack:** Next.js API routes, Groq LLM (gpt-oss-120b), Zustand, Tailwind CSS, Vitest

**Spec:** `docs/superpowers/specs/2026-03-15-word-definition-panel-design.md`

---

## File Structure

### New files
| File | Responsibility |
|------|---------------|
| `webapp/src/types/definition.ts` | Request/response types for definition API |
| `webapp/src/lib/translation/defineWord.ts` | LLM prompts, Groq API call with retry, response parsing |
| `webapp/src/lib/__tests__/defineWord.test.ts` | Tests for response parsing logic |
| `webapp/src/app/api/define/route.ts` | API endpoint: auth, rate limit, call LLM, return parsed definition |
| `webapp/src/services/definitionService.ts` | Client-side function to call `/api/define` |
| `webapp/src/store/definitionStore.ts` | Zustand store: panel open/close, current definition, loading, error |
| `webapp/src/app/reader/components/DefinitionPanel.tsx` | Side panel UI with content layout, shimmer, error states |

### Modified files
| File | Change |
|------|--------|
| `webapp/src/app/reader/components/AlignedSentence.tsx` | Add `sourceLang` prop, `onClick` handler to source token spans |
| `webapp/src/app/reader/components/InterlinearSentence.tsx` | Add `sourceLang` prop, `onClick` handler to source token spans |
| `webapp/src/app/reader/components/PageView.tsx` | Thread `sourceLang` prop to `AlignedSentence` |
| `webapp/src/app/reader/components/InterlinearView.tsx` | Thread `sourceLang` prop to `InterlinearSentence` |
| `webapp/src/app/reader/components/Reader.tsx` | Pass `sourceLang`, import and render `DefinitionPanel` |

---

## Chunk 1: Backend — Types, LLM Module, API Endpoint

### Task 1: Definition Types

**Files:**
- Create: `webapp/src/types/definition.ts`

- [ ] **Step 1: Create the types file**

```typescript
// webapp/src/types/definition.ts

export interface DefineRequest {
  sourceText: string;
  alignedText: string;
  sourceLang: string;
  type: 'word' | 'expression';
  sentenceContext: string;
  sentenceTranslation: string;
}

export interface DefinitionExample {
  source: string;
  translation: string;
}

export interface WordDefinition {
  type: 'word';
  partOfSpeech: string;
  note: string | null;
  examples: DefinitionExample[];
  synonyms: string[];
}

export interface ExpressionDefinition {
  type: 'expression';
  meaning: string;
  examples: DefinitionExample[];
  similarExpressions: string[];
}

export type Definition = WordDefinition | ExpressionDefinition;
```

- [ ] **Step 2: Commit**

```bash
git add webapp/src/types/definition.ts
git commit -m "add definition request/response types"
```

---

### Task 2: LLM Definition Module

**Files:**
- Create: `webapp/src/lib/translation/defineWord.ts`
- Create: `webapp/src/lib/__tests__/defineWord.test.ts`

- [ ] **Step 1: Write parsing tests**

```typescript
// webapp/src/lib/__tests__/defineWord.test.ts
import { describe, it, expect } from 'vitest'
import { parseWordResponse, parseExpressionResponse } from '../translation/defineWord'

describe('parseWordResponse', () => {
  it('parses complete word response with NOTE', () => {
    const raw = `PART_OF_SPEECH: verb
NOTE: "mot" is a dialectal form of "moet".
EXAMPLE_1: Je mot nu gaan slapen. ||| You have to go to sleep now.
EXAMPLE_2: Hij mot de deur dichtdoen. ||| He has to close the door.
SYNONYMS: dient te, verplicht zijn`

    const result = parseWordResponse(raw)
    expect(result).toEqual({
      type: 'word',
      partOfSpeech: 'verb',
      note: '"mot" is a dialectal form of "moet".',
      examples: [
        { source: 'Je mot nu gaan slapen.', translation: 'You have to go to sleep now.' },
        { source: 'Hij mot de deur dichtdoen.', translation: 'He has to close the door.' },
      ],
      synonyms: ['dient te', 'verplicht zijn'],
    })
  })

  it('parses word response without NOTE', () => {
    const raw = `PART_OF_SPEECH: noun
EXAMPLE_1: Zijn bewondering groeide. ||| His admiration grew.
EXAMPLE_2: Vol bewondering keek ze. ||| She looked with admiration.
SYNONYMS: verwondering, ontzag, respect`

    const result = parseWordResponse(raw)
    expect(result.note).toBeNull()
    expect(result.partOfSpeech).toBe('noun')
    expect(result.examples).toHaveLength(2)
    expect(result.synonyms).toEqual(['verwondering', 'ontzag', 'respect'])
  })

  it('handles partial response with missing synonyms', () => {
    const raw = `PART_OF_SPEECH: adj
EXAMPLE_1: Het is gezellig. ||| It is cozy.
EXAMPLE_2: Wat gezellig! ||| How cozy!`

    const result = parseWordResponse(raw)
    expect(result.partOfSpeech).toBe('adj')
    expect(result.examples).toHaveLength(2)
    expect(result.synonyms).toEqual([])
  })

  it('handles LLM markdown formatting in examples', () => {
    const raw = `PART_OF_SPEECH: verb
EXAMPLE_1: Hij **moet** komen. ||| He **must** come.
EXAMPLE_2: Ze moet gaan. ||| She must go.
SYNONYMS: dient, hoeft`

    const result = parseWordResponse(raw)
    // Should strip markdown bold
    expect(result.examples[0].source).toBe('Hij moet komen.')
  })
})

describe('parseExpressionResponse', () => {
  it('parses complete expression response', () => {
    const raw = `MEANING: Describes someone who changes opinions depending on the situation. Usually negative, suggesting opportunism.
EXAMPLE_1: Je kunt hem niet vertrouwen, hij waait met alle winden mee. ||| You can't trust him; he blows with all winds.
EXAMPLE_2: Een goede leider waait niet met alle winden mee. ||| A good leader doesn't blow with all winds.
SIMILAR: to be a weather vane, to sit on the fence`

    const result = parseExpressionResponse(raw)
    expect(result).toEqual({
      type: 'expression',
      meaning: 'Describes someone who changes opinions depending on the situation. Usually negative, suggesting opportunism.',
      examples: [
        { source: 'Je kunt hem niet vertrouwen, hij waait met alle winden mee.', translation: "You can't trust him; he blows with all winds." },
        { source: 'Een goede leider waait niet met alle winden mee.', translation: "A good leader doesn't blow with all winds." },
      ],
      similarExpressions: ['to be a weather vane', 'to sit on the fence'],
    })
  })

  it('handles multiline MEANING', () => {
    const raw = `MEANING: First line of meaning.
Second line of meaning continues here.
EXAMPLE_1: Voorbeeld een. ||| Example one.
EXAMPLE_2: Voorbeeld twee. ||| Example two.
SIMILAR: expression one, expression two`

    const result = parseExpressionResponse(raw)
    expect(result.meaning).toBe('First line of meaning. Second line of meaning continues here.')
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd webapp && npx vitest run src/lib/__tests__/defineWord.test.ts`
Expected: FAIL — module not found

- [ ] **Step 3: Implement the LLM module**

```typescript
// webapp/src/lib/translation/defineWord.ts

import type { WordDefinition, ExpressionDefinition } from '@/types/definition';
import type { GroqUsage } from '@/types/translation';

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
const MODEL = 'openai/gpt-oss-120b';
const MAX_RETRIES = 5;
const BASE_DELAY_MS = 500;
const MAX_DELAY_MS = 16_000;

// ── Prompts ──

const WORD_SYSTEM = `You are a language learning assistant. A learner is reading a text and clicked on a word to learn more about it. They already see the word's aligned English translation from the text.

Your job: provide structured information that helps them understand and remember this word.

Rules:
- PART_OF_SPEECH: Use the standard abbreviation (noun, verb, adj, adv, particle, prep, conj, det, pron)
- NOTE: ONLY include this line when the aligned translation is actively misleading or the word means something substantially different from what the alignment suggests. Examples where NOTE is needed: a dialectal spelling the learner won't recognize, a word whose aligned translation only captures one facet of a much broader meaning, or a false cognate. Do NOT add a NOTE for compound words, diminutives, cognates, or any case where the aligned translation is a reasonable equivalent — even if you could say something mildly interesting about the word.
- EXAMPLES: Two short, natural example sentences in the source language with English translations. Use the EXACT word form the learner encountered (not the standard/dictionary form). Use different contexts than the original sentence. Do not use bold or other formatting in examples.
- SYNONYMS: 2-3 synonyms in the SOURCE language (not English). Never include the word itself as a synonym.

Format your response EXACTLY as (omit the NOTE line entirely if not needed):
PART_OF_SPEECH: [part of speech]
NOTE: [only if alignment is misleading]
EXAMPLE_1: [source language sentence] ||| [English translation]
EXAMPLE_2: [source language sentence] ||| [English translation]
SYNONYMS: [word1], [word2], [word3]`;

const EXPRESSION_SYSTEM = `You are a language learning assistant. A learner is reading a text and clicked on a multi-word expression. They can see the individual word alignments, but the expression's meaning is not obvious from those individual translations.

Your job: explain the figurative/idiomatic meaning and help them recognize this expression in the future.

Rules:
- MEANING: Explain the figurative meaning clearly. Include whether it's positive/negative/neutral and in what contexts it's typically used. Keep it to 2-3 sentences.
- EXAMPLES: Two natural example sentences in the source language with English translations. Show the expression used naturally — conjugate or adjust the expression to fit the sentence grammar. Do not use bold, asterisks, or other formatting in examples.
- SIMILAR: 2 similar expressions or idioms in English that convey the same idea. These should be actual idioms or set phrases, not just literal translations.

Format your response EXACTLY as:
MEANING: [figurative definition, connotation, when to use it]
EXAMPLE_1: [source language sentence] ||| [English translation]
EXAMPLE_2: [source language sentence] ||| [English translation]
SIMILAR: [English expression 1], [English expression 2]`;

// ── Parsing ──

function stripMarkdown(text: string): string {
  return text.replace(/\*\*(.+?)\*\*/g, '$1').replace(/__(.+?)__/g, '$1');
}

function parseExample(line: string): { source: string; translation: string } | null {
  const parts = line.split('|||');
  if (parts.length < 2) return null;
  return {
    source: stripMarkdown(parts[0].trim()),
    translation: stripMarkdown(parts.slice(1).join('|||').trim()),
  };
}

export function parseWordResponse(raw: string): WordDefinition {
  const lines = raw.split('\n');
  let partOfSpeech = '';
  let note: string | null = null;
  const examples: { source: string; translation: string }[] = [];
  let synonyms: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('PART_OF_SPEECH:')) {
      partOfSpeech = trimmed.slice('PART_OF_SPEECH:'.length).trim();
    } else if (trimmed.startsWith('NOTE:')) {
      note = trimmed.slice('NOTE:'.length).trim();
    } else if (trimmed.startsWith('EXAMPLE_1:') || trimmed.startsWith('EXAMPLE_2:')) {
      const prefix = trimmed.startsWith('EXAMPLE_1:') ? 'EXAMPLE_1:' : 'EXAMPLE_2:';
      const example = parseExample(trimmed.slice(prefix.length));
      if (example) examples.push(example);
    } else if (trimmed.startsWith('SYNONYMS:')) {
      synonyms = trimmed.slice('SYNONYMS:'.length).split(',').map(s => s.trim()).filter(Boolean);
    }
  }

  return { type: 'word', partOfSpeech, note, examples, synonyms };
}

export function parseExpressionResponse(raw: string): ExpressionDefinition {
  const lines = raw.split('\n');
  const meaningLines: string[] = [];
  const examples: { source: string; translation: string }[] = [];
  let similarExpressions: string[] = [];
  let inMeaning = false;

  const KEYWORDS = ['EXAMPLE_1:', 'EXAMPLE_2:', 'SIMILAR:'];

  for (const line of lines) {
    const trimmed = line.trim();

    if (trimmed.startsWith('MEANING:')) {
      inMeaning = true;
      const rest = trimmed.slice('MEANING:'.length).trim();
      if (rest) meaningLines.push(rest);
    } else if (KEYWORDS.some(k => trimmed.startsWith(k))) {
      inMeaning = false;
      if (trimmed.startsWith('EXAMPLE_1:') || trimmed.startsWith('EXAMPLE_2:')) {
        const prefix = trimmed.startsWith('EXAMPLE_1:') ? 'EXAMPLE_1:' : 'EXAMPLE_2:';
        const example = parseExample(trimmed.slice(prefix.length));
        if (example) examples.push(example);
      } else if (trimmed.startsWith('SIMILAR:')) {
        similarExpressions = trimmed.slice('SIMILAR:'.length).split(',').map(s => s.trim()).filter(Boolean);
      }
    } else if (inMeaning && trimmed) {
      meaningLines.push(trimmed);
    }
  }

  return {
    type: 'expression',
    meaning: meaningLines.join(' '),
    examples,
    similarExpressions,
  };
}

// ── Groq API ──

interface DefineResult {
  definition: WordDefinition | ExpressionDefinition;
  usage: GroqUsage;
}

async function callGroq(
  apiKey: string,
  systemPrompt: string,
  userPrompt: string,
): Promise<{ content: string; usage: GroqUsage }> {
  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    if (attempt > 0) {
      const baseDelay = Math.min(BASE_DELAY_MS * Math.pow(2, attempt - 1), MAX_DELAY_MS);
      const jitter = baseDelay * 0.2 * Math.random();
      await new Promise(resolve => setTimeout(resolve, baseDelay + jitter));
    }

    const resp = await fetch(GROQ_URL, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: MODEL,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        temperature: 0.0,
        max_completion_tokens: 2048,
        reasoning_effort: 'medium',
      }),
    });

    if (resp.ok) {
      const data = await resp.json();
      const content = data.choices?.[0]?.message?.content;
      if (!content) throw new Error('Groq returned empty content');
      return {
        content,
        usage: {
          promptTokens: data.usage?.prompt_tokens ?? 0,
          completionTokens: data.usage?.completion_tokens ?? 0,
          totalTokens: data.usage?.total_tokens ?? 0,
          model: MODEL,
        },
      };
    }

    const status = resp.status;
    const errBody = await resp.text().catch(() => '');

    if (status === 429 || status >= 500) {
      lastError = new Error(`Groq ${status}: ${errBody.slice(0, 200)}`);
      // Respect Retry-After header if present
      const retryAfter = resp.headers.get('retry-after');
      if (retryAfter && attempt < MAX_RETRIES) {
        const retryMs = parseInt(retryAfter, 10) * 1000;
        if (!isNaN(retryMs) && retryMs > 0 && retryMs <= MAX_DELAY_MS) {
          await new Promise(resolve => setTimeout(resolve, retryMs));
        }
      }
      continue;
    }

    throw new Error(`Groq API error ${status}: ${errBody.slice(0, 200)}`);
  }

  throw lastError ?? new Error('Definition generation failed after retries');
}

// ── Public API ──

export async function defineWord(
  apiKey: string,
  sourceText: string,
  alignedText: string,
  sourceLang: string,
  sentenceContext: string,
  sentenceTranslation: string,
): Promise<DefineResult> {
  const userPrompt = `Word: "${sourceText}"
Aligned translation: "${alignedText}"
Sentence: "${sentenceContext}"
Translation: "${sentenceTranslation}"
Language: ${sourceLang}`;

  const { content, usage } = await callGroq(apiKey, WORD_SYSTEM, userPrompt);
  return { definition: parseWordResponse(content), usage };
}

export async function defineExpression(
  apiKey: string,
  sourceText: string,
  alignedText: string,
  sourceLang: string,
  sentenceContext: string,
  sentenceTranslation: string,
): Promise<DefineResult> {
  const userPrompt = `Expression: "${sourceText}"
Aligned words: "${alignedText}"
Sentence: "${sentenceContext}"
Translation: "${sentenceTranslation}"
Language: ${sourceLang}`;

  const { content, usage } = await callGroq(apiKey, EXPRESSION_SYSTEM, userPrompt);
  return { definition: parseExpressionResponse(content), usage };
}
```

Note: `GroqUsage` is imported from `@/types/translation` where it already exists. Do not duplicate it in `definition.ts`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd webapp && npx vitest run src/lib/__tests__/defineWord.test.ts`
Expected: All tests PASS

- [ ] **Step 5: Commit**

```bash
git add webapp/src/lib/translation/defineWord.ts webapp/src/lib/__tests__/defineWord.test.ts
git commit -m "add LLM definition module with parsing and tests"
```

---

### Task 3: API Endpoint

**Files:**
- Create: `webapp/src/app/api/define/route.ts`

- [ ] **Step 1: Create the API route**

Follow the exact pattern from `align-sentences/route.ts`: auth check → rate limit → validate → process → log usage → return.

```typescript
// webapp/src/app/api/define/route.ts

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { translationRateLimit } from '@/lib/rateLimit';
import { defineWord, defineExpression } from '@/lib/translation/defineWord';
import { logUsage } from '@/lib/db/usage-actions';
import type { DefineRequest } from '@/types/definition';

export const maxDuration = 60;

export async function POST(request: NextRequest) {
  // Auth check
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // Rate limiting
  const rateLimitResult = await translationRateLimit.limit(user.id);
  if (!rateLimitResult.success) {
    return NextResponse.json(
      { error: 'Rate limit exceeded' },
      {
        status: 429,
        headers: {
          'X-RateLimit-Limit': rateLimitResult.limit.toString(),
          'X-RateLimit-Remaining': rateLimitResult.remaining.toString(),
          'X-RateLimit-Reset': rateLimitResult.reset.toString(),
        },
      },
    );
  }

  // Parse and validate request
  let body: DefineRequest;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const { sourceText, alignedText, sourceLang, type, sentenceContext, sentenceTranslation } = body;
  if (!sourceText || !alignedText || !sourceLang || !type || !sentenceContext || !sentenceTranslation) {
    return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
  }
  if (type !== 'word' && type !== 'expression') {
    return NextResponse.json({ error: 'type must be "word" or "expression"' }, { status: 400 });
  }

  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: 'Translation service unavailable' }, { status: 503 });
  }

  try {
    const result = type === 'word'
      ? await defineWord(apiKey, sourceText, alignedText, sourceLang, sentenceContext, sentenceTranslation)
      : await defineExpression(apiKey, sourceText, alignedText, sourceLang, sentenceContext, sentenceTranslation);

    // Fire-and-forget usage logging
    if (result.usage.totalTokens > 0) {
      logUsage(user.id, 'define', result.usage, user.email).catch(err =>
        console.error('Failed to log definition usage:', err)
      );
    }

    return NextResponse.json(result.definition);
  } catch (err) {
    console.error('Definition generation failed:', err);
    return NextResponse.json(
      { error: 'Failed to generate definition' },
      { status: 502 },
    );
  }
}
```

- [ ] **Step 2: Commit**

```bash
git add webapp/src/app/api/define/route.ts
git commit -m "add /api/define endpoint for word and expression definitions"
```

---

## Chunk 2: Frontend — Store, Service, Panel, Wiring

### Task 4: Client Service

**Files:**
- Create: `webapp/src/services/definitionService.ts`

- [ ] **Step 1: Create the client service**

```typescript
// webapp/src/services/definitionService.ts

import type { DefineRequest, Definition } from '@/types/definition';

export async function fetchDefinition(
  request: DefineRequest,
  signal?: AbortSignal,
): Promise<Definition> {
  const resp = await fetch('/api/define', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
    signal,
  });

  if (!resp.ok) {
    const body = await resp.text().catch(() => '');
    throw new Error(`Definition request failed (${resp.status}): ${body}`);
  }

  return resp.json();
}
```

- [ ] **Step 2: Commit**

```bash
git add webapp/src/services/definitionService.ts
git commit -m "add client service for definition API"
```

---

### Task 5: Zustand Store

**Files:**
- Create: `webapp/src/store/definitionStore.ts`

- [ ] **Step 1: Create the store**

Follow the pattern from `hoverStore.ts`: interface, create store, export selectors.

```typescript
// webapp/src/store/definitionStore.ts

import { create } from 'zustand';
import type { Definition, DefineRequest } from '@/types/definition';
import { fetchDefinition } from '@/services/definitionService';

interface DefinitionState {
  isOpen: boolean;
  isLoading: boolean;
  error: string | null;
  definition: Definition | null;
  /** The source text currently displayed (for checking if panel needs update) */
  currentSourceText: string | null;
  /** Last request — kept for retry on error */
  lastRequest: DefineRequest | null;

  requestDefinition: (request: DefineRequest) => void;
  retryLastRequest: () => void;
  closePanel: () => void;
}

let abortController: AbortController | null = null;

export const useDefinitionStore = create<DefinitionState>()((set, get) => ({
  isOpen: false,
  isLoading: false,
  error: null,
  definition: null,
  currentSourceText: null,
  lastRequest: null,

  requestDefinition: (request: DefineRequest) => {
    // Abort any in-flight request
    if (abortController) abortController.abort();
    abortController = new AbortController();

    const { sourceText } = request;

    // If clicking the same word that's already open, close the panel
    if (get().isOpen && get().currentSourceText === sourceText) {
      set({ isOpen: false, isLoading: false, error: null, definition: null, currentSourceText: null, lastRequest: null });
      return;
    }

    // Keep previous definition visible during loading (enables crossfade)
    set({ isOpen: true, isLoading: true, error: null, currentSourceText: sourceText, lastRequest: request });

    fetchDefinition(request, abortController.signal)
      .then(definition => {
        // Only update if this is still the current request
        if (get().currentSourceText === sourceText) {
          set({ definition, isLoading: false });
        }
      })
      .catch(err => {
        if (err instanceof Error && err.name === 'AbortError') return;
        if (get().currentSourceText === sourceText) {
          const is429 = err instanceof Error && err.message.includes('(429)');
          const errorMsg = is429
            ? 'Please wait a moment before trying again.'
            : (err instanceof Error ? err.message : 'Failed to load definition');
          set({ error: errorMsg, isLoading: false, definition: null });
        }
      });
  },

  retryLastRequest: () => {
    const { lastRequest } = get();
    if (lastRequest) {
      // Clear current state and force a fresh request
      set({ currentSourceText: null });
      get().requestDefinition(lastRequest);
    }
  },

  closePanel: () => {
    if (abortController) abortController.abort();
    set({ isOpen: false, isLoading: false, error: null, definition: null, currentSourceText: null, lastRequest: null });
  },
}));
```

- [ ] **Step 2: Commit**

```bash
git add webapp/src/store/definitionStore.ts
git commit -m "add Zustand store for definition panel state"
```

---

### Task 6: DefinitionPanel Component

**Files:**
- Create: `webapp/src/app/reader/components/DefinitionPanel.tsx`

- [ ] **Step 1: Create the panel component**

Follow the pattern from `SidebarMenu.tsx`: fixed positioning, backdrop, translate-x transition, Escape to close.

```tsx
// webapp/src/app/reader/components/DefinitionPanel.tsx

'use client';

import { useEffect, useCallback } from 'react';
import { useDefinitionStore } from '@/store/definitionStore';
import { useReducedMotion } from '../hooks/useReducedMotion';
import type { WordDefinition, ExpressionDefinition } from '@/types/definition';

const SHIMMER_WIDTHS = [85, 72, 90, 65, 78, 88, 70, 82]; // deterministic widths

function ShimmerBlock() {
  return (
    <div className="space-y-3 animate-pulse">
      {SHIMMER_WIDTHS.map((w, i) => (
        <div key={i} className="h-4 bg-base-300 rounded" style={{ width: `${w}%` }} />
      ))}
    </div>
  );
}

function WordContent({ def }: { def: WordDefinition }) {
  return (
    <div className="space-y-4">
      <span className="text-xs uppercase tracking-wide text-base-content/50">{def.partOfSpeech}</span>

      {def.note && (
        <div className="text-sm text-base-content/70 bg-base-200 rounded-lg px-3 py-2">
          {def.note}
        </div>
      )}

      <div>
        <h4 className="text-xs font-medium uppercase tracking-wide text-base-content/50 mb-2">Examples</h4>
        <div className="space-y-3">
          {def.examples.map((ex, i) => (
            <div key={i}>
              <p className="text-sm italic text-base-content">{ex.source}</p>
              <p className="text-xs text-base-content/60 mt-0.5">{ex.translation}</p>
            </div>
          ))}
        </div>
      </div>

      {def.synonyms.length > 0 && (
        <div>
          <h4 className="text-xs font-medium uppercase tracking-wide text-base-content/50 mb-2">Synonyms</h4>
          <p className="text-sm text-base-content">
            {def.synonyms.join(' \u00b7 ')}
          </p>
        </div>
      )}
    </div>
  );
}

function ExpressionContent({ def }: { def: ExpressionDefinition }) {
  return (
    <div className="space-y-4">
      <div>
        <h4 className="text-xs font-medium uppercase tracking-wide text-base-content/50 mb-2">Meaning</h4>
        <p className="text-sm text-base-content">{def.meaning}</p>
      </div>

      <div>
        <h4 className="text-xs font-medium uppercase tracking-wide text-base-content/50 mb-2">Examples</h4>
        <div className="space-y-3">
          {def.examples.map((ex, i) => (
            <div key={i}>
              <p className="text-sm italic text-base-content">{ex.source}</p>
              <p className="text-xs text-base-content/60 mt-0.5">{ex.translation}</p>
            </div>
          ))}
        </div>
      </div>

      {def.similarExpressions.length > 0 && (
        <div>
          <h4 className="text-xs font-medium uppercase tracking-wide text-base-content/50 mb-2">Similar in English</h4>
          <p className="text-sm text-base-content">
            {def.similarExpressions.join(' \u00b7 ')}
          </p>
        </div>
      )}
    </div>
  );
}

export default function DefinitionPanel() {
  const { isOpen, isLoading, error, definition, currentSourceText, closePanel, retryLastRequest } = useDefinitionStore();
  const reducedMotion = useReducedMotion();

  const handleEscape = useCallback((e: KeyboardEvent) => {
    if (e.key === 'Escape') closePanel();
  }, [closePanel]);

  useEffect(() => {
    if (isOpen) {
      document.addEventListener('keydown', handleEscape);
      return () => document.removeEventListener('keydown', handleEscape);
    }
  }, [isOpen, handleEscape]);

  const transitionDuration = reducedMotion ? 'duration-0' : 'duration-200';
  const backdropDuration = reducedMotion ? 'duration-0' : 'duration-150';

  return (
    <>
      {/* Backdrop */}
      <div
        className={`fixed inset-0 z-40 bg-black/30 transition-opacity ${backdropDuration} ${
          isOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
        onClick={closePanel}
      />

      {/* Panel */}
      <div
        className={`fixed top-0 right-0 h-full w-[360px] max-w-full z-50 bg-base-100 border-l border-base-300 shadow-xl flex flex-col transition-transform ${transitionDuration} ease-out ${
          isOpen ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-base-300">
          <span className="font-medium text-base-content truncate">
            {currentSourceText ?? ''}
          </span>
          <button
            onClick={closePanel}
            className="btn btn-ghost btn-sm btn-square"
            aria-label="Close definition panel"
          >
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-5 h-5">
              <path d="M6.28 5.22a.75.75 0 00-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 101.06 1.06L10 11.06l3.72 3.72a.75.75 0 101.06-1.06L11.06 10l3.72-3.72a.75.75 0 00-1.06-1.06L10 8.94 6.28 5.22z" />
            </svg>
          </button>
        </div>

        {/* Content — crossfade via opacity transition */}
        <div className="flex-1 overflow-y-auto px-4 py-4 relative">
          {/* Loading shimmer — shown on top when loading */}
          <div className={`transition-opacity ${backdropDuration} ${isLoading ? 'opacity-100' : 'opacity-0 absolute inset-x-4 top-4 pointer-events-none'}`}>
            <ShimmerBlock />
          </div>

          {/* Error state */}
          {error && !isLoading && (
            <div className="text-sm text-error">
              <p>{error}</p>
              <button onClick={retryLastRequest} className="btn btn-ghost btn-xs mt-2">
                Try again
              </button>
            </div>
          )}

          {/* Definition content — visible when not loading and no error */}
          <div className={`transition-opacity ${backdropDuration} ${!isLoading && definition ? 'opacity-100' : 'opacity-0 absolute inset-x-4 top-4 pointer-events-none'}`}>
            {definition?.type === 'word' && <WordContent def={definition} />}
            {definition?.type === 'expression' && <ExpressionContent def={definition} />}
          </div>
        </div>
      </div>
    </>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add webapp/src/app/reader/components/DefinitionPanel.tsx
git commit -m "add DefinitionPanel component with shimmer loading and error states"
```

---

### Task 7: Wire Up Click Handlers

**Files:**
- Modify: `webapp/src/app/reader/components/AlignedSentence.tsx`
- Modify: `webapp/src/app/reader/components/InterlinearSentence.tsx`
- Modify: `webapp/src/app/reader/components/Reader.tsx`

- [ ] **Step 1: Thread `sourceLang` prop through the component tree**

`sourceLang` is available in `Reader.tsx` as `book.sourceLanguage` but is not currently passed to sentence components. Add it to the following component interfaces and prop-passing:

1. **`PageView.tsx`**: Add `sourceLang: string` to props. Pass it through to `AlignedSentence`.
2. **`InterlinearView.tsx`**: Add `sourceLang: string` to props. Pass it through to `InterlinearSentence`.
3. **`AlignedSentence.tsx`**: Add `sourceLang: string` to props.
4. **`InterlinearSentence.tsx`**: Add `sourceLang: string` to props.
5. **`Reader.tsx`**: Pass `sourceLang={book.sourceLanguage}` to `PageView` and `InterlinearView`.

Read each file first to find the exact props interface and insertion point.

- [ ] **Step 2: Add onClick to AlignedSentence source tokens**

Import `useDefinitionStore` in `AlignedSentence.tsx`. Add an `onClick` handler to each source word `<span>` alongside existing `onMouseEnter`/`onMouseLeave`. Also add `cursor-pointer` class to aligned source word spans.

The sentence component calls the store directly (same pattern as `useHoverStore`):

```typescript
// In AlignedSentence.tsx — add to the source word span onClick:
onClick={() => {
  const group = groups[idx]; // alignment group for this word
  if (!group) return; // unaligned word — no definition

  const srcTokens = sentence.srcTokens;
  const t4tTokens = sentence.t4tTokens;

  const sourceText = group.isIdiom
    ? group.sourceWords.map(i => srcTokens[i]).join(' ')
    : srcTokens[idx];
  const alignedText = group.targetWords.map(i => t4tTokens[i]).join(' ');

  useDefinitionStore.getState().requestDefinition({
    sourceText,
    alignedText,
    sourceLang,  // now available as a prop
    type: group.isIdiom ? 'expression' : 'word',
    sentenceContext: sentence.original,
    sentenceTranslation: sentence.t4t,
  });
}}
```

- [ ] **Step 3: Add onClick to InterlinearSentence source tokens**

Same pattern as Step 2 — import `useDefinitionStore`, add `onClick` handler to source word spans. Read the file first to find the exact span elements.

- [ ] **Step 4: Render DefinitionPanel in Reader.tsx**

Add at the end of the Reader component JSX:
```tsx
<DefinitionPanel />
```

No props needed — it reads from the Zustand store.

- [ ] **Step 5: Test manually**

1. Run `cd webapp && npm run dev`
2. Open a book with translations and alignments
3. Click a source word → panel should slide in with shimmer, then show definition
4. Click X → panel closes
5. Press Escape → panel closes
6. Click outside panel → panel closes
7. Click different word while open → content updates
8. Click same word while open → panel closes (toggle)

- [ ] **Step 6: Commit**

```bash
git add webapp/src/app/reader/components/AlignedSentence.tsx webapp/src/app/reader/components/InterlinearSentence.tsx webapp/src/app/reader/components/PageView.tsx webapp/src/app/reader/components/InterlinearView.tsx webapp/src/app/reader/components/Reader.tsx
git commit -m "wire up word click handlers and render DefinitionPanel in reader"
```

---

## Chunk 3: Polish & Push

### Task 8: Final Review and Push

- [ ] **Step 1: Run all tests**

Run: `cd webapp && npx vitest run`
Expected: All tests pass (existing + new defineWord tests)

- [ ] **Step 2: Run linter**

Run: `cd webapp && npx next lint`
Expected: No errors

- [ ] **Step 3: Push**

```bash
git push
```
