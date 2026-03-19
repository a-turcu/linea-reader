# Word Definition Panel — Design Spec

## Overview

When a user clicks a word in the source text, a side panel slides in showing a structured definition. The definition builds on the alignment the user already sees (word-to-word translation) and adds depth: usage examples, synonyms, or figurative meaning depending on whether the clicked word is a single word or part of an idiom/expression.

## Detection: Word vs Expression

The `isIdiom` flag on `AlignmentGroup` determines the type:

```typescript
const group = alignmentGroups[sourceWordIndex];
if (group?.isIdiom) {
  // type = 'expression'
  // sourceText = group.sourceWords mapped to srcTokens, joined with spaces
  // alignedText = group.targetWords mapped to t4tTokens, joined with spaces
} else {
  // type = 'word'
  // sourceText = srcTokens[sourceWordIndex]
  // alignedText = group.targetWords mapped to t4tTokens, joined with spaces
}
```

Only aligned words are clickable. Unaligned words (no alignment group) do not trigger the panel.

## Definition Structure

### Single Word

Fields:
- **Part of speech** (noun, verb, adj, adv, particle, prep, conj, det, pron)
- **Note** (optional) — only when the alignment is actively misleading or the word means something substantially different. Omitted for straightforward alignments.
- **Examples** (2) — source language sentences with English translations. Use the exact word form encountered.
- **Synonyms** (2-3) — in the source language, not English.

Illustrative example for "mot" (Dutch, dialectal form of "moet") aligned to "have to" — shows what a NOTE looks like when present:

```
PART_OF_SPEECH: verb
NOTE: "mot" is a non-standard spelling of the standard Dutch verb "moet", meaning "have to / must".
EXAMPLE_1: Je mot nu echt gaan slapen. ||| You really have to go to sleep now.
EXAMPLE_2: Hij mot de deur dichtdoen. ||| He has to close the door.
SYNONYMS: dient te, verplicht zijn
```

Note: In testing, the LLM did not always produce a NOTE for dialectal forms. The prompt instructs it to include NOTEs only when the alignment is "actively misleading." Whether dialectal spelling qualifies is an edge case — the LLM's judgment here is acceptable.

Example output for "bewondering" aligned to "admiration" (no note needed):

```
PART_OF_SPEECH: noun
EXAMPLE_1: Zijn bewondering voor de schilderijen groeide met elke nieuwe expositie. ||| His admiration for the paintings grew with each new exhibition.
EXAMPLE_2: Ondanks haar bewondering voor de sport, besloot ze nooit deel te nemen. ||| Despite her admiration for the sport, she decided never to take part.
SYNONYMS: verwondering, ontzag, respect
```

### Expression / Idiom

Fields:
- **Meaning** — figurative definition, connotation (positive/negative/neutral), when to use it. 2-3 sentences.
- **Examples** (2) — source language sentences with English translations. Expression conjugated naturally.
- **Similar expressions in English** (2) — actual idioms or set phrases, not literal translations.

Example output for "uit zijn humeur te raken" aligned to "to lose his temper":

```
MEANING: "Uit zijn/haar humeur te raken" means to become angry or to lose one's good mood; it carries a negative connotation and is used when someone who was previously calm suddenly gets irritated or upset.
EXAMPLE_1: Hij probeerde het gesprek vriendelijk te houden, maar hij raakte uit zijn humeur toen hij de leugen hoorde. ||| He tried to keep the conversation friendly, but he lost his temper when he heard the lie.
EXAMPLE_2: Na uren wachten raakte de klant uit haar humeur en begon ze te schreeuwen. ||| After hours of waiting, the customer lost her temper and started shouting.
SIMILAR: lose one's temper, fly off the handle
```

## LLM Prompts

Two system prompts, one per type. Both tested against 12 cases from Dutch literary text (gold-set from expression-detection experiments).

- Model: Groq gpt-oss-120b
- Reasoning effort: medium
- Temperature: 0.0
- Avg latency: ~1000ms
- Avg tokens: ~450 prompt + ~450 completion

Prompts are in `experiments/word-definition/prompts.ts`. Test results in `experiments/word-definition/results.txt`.

### Prompt inputs

Both prompts receive:
- `sourceText` — the word or expression
- `alignedText` — the English alignment from the translation
- `sentenceContext` — the full source sentence
- `sentenceTranslation` — the full English translation of the sentence
- `sourceLang` — language code (nl, it, de, fr, es)

Sentence context is included because function words and particles (Dutch: toch, er, wel; German: doch, mal, schon; French: bien, en, si; Italian: ci, proprio; Spanish: ya, pues) can have the same alignment but different meanings based on context. The sentence disambiguates.

## API Endpoint

### POST /api/define

Auth required. Rate-limited (same limits as other endpoints). Definitions are quota-exempt — they do not count toward the monthly page translation quota. This prevents a curious learner from exhausting their quota by clicking words without translating any pages.

**Request:**
```typescript
{
  sourceText: string,            // "mot" or "ten spijt"
  alignedText: string,           // "have to" or "despite"
  sourceLang: string,            // "nl"
  type: "word" | "expression",
  sentenceContext: string,        // full source sentence
  sentenceTranslation: string    // full English translation
}
```

**Response:**
```typescript
// Word response
{
  type: "word",
  partOfSpeech: string,
  note: string | null,
  examples: Array<{ source: string, translation: string }>,
  synonyms: string[]
}

// Expression response
{
  type: "expression",
  meaning: string,
  examples: Array<{ source: string, translation: string }>,
  similarExpressions: string[]
}
```

**Server-side flow:**
1. Auth check + rate limiting
2. Call Groq gpt-oss-120b with appropriate prompt (word or expression)
3. Parse structured response (see Parsing section below)
4. Log usage to `usage_logs` table
5. Return parsed definition

### Response Parsing

The LLM outputs line-delimited text with keyword prefixes. Parsing strategy:

- Split response by newlines, match each line against `KEY: value` pattern
- For examples, split on `|||` to separate source and translation
- For synonyms/similar expressions, split on `,` and trim
- NOTE line may be absent — if no line starts with `NOTE:`, set `note: null`
- MEANING may span multiple lines — collect all text between `MEANING:` and the next keyword prefix

**Error handling:**
- If the LLM returns unparseable output, return a `400` with `{ error: "Failed to parse definition" }`
- If required fields are missing (e.g., no EXAMPLE lines), return partial data with available fields rather than failing entirely
- If the Groq API returns 429/500, retry with exponential backoff (same pattern as `llmAlign.ts`)

## UI: Side Panel

### Supported View Modes

The definition panel works in all view modes that have alignment data:
- **Side-by-side**: Panel overlaps the translation column (right side)
- **Interlinear**: Panel overlaps from the right edge of the reader content area
- **Overlay (T4T)**: Same as interlinear — panel slides over the right edge
- **Original-only**: Not supported (no alignments visible, no click targets)

### Layout

- Slides in from the right edge, overlapping translation content
- Width: ~360px on desktop, full-width on mobile
- Semi-transparent scrim behind (click scrim to dismiss)
- X button in the top-right corner

```
+-------------------------------+
|  [word] -> [alignment]   [X]  |
|  verb                          |
|                                |
|  (i) "mot" is a dialectal...   |  <- NOTE (only when present)
|                                |
|  Examples                      |
|  "Je mot nu echt gaan..."      |
|   You really have to go...     |
|                                |
|  "Hij mot de deur..."          |
|   He has to close the door.    |
|                                |
|  Synonyms                      |
|  dient te . verplicht zijn     |
+-------------------------------+
```

For expressions, the layout shows Meaning before Examples, and Similar Expressions instead of Synonyms.

### Interactions

- Click aligned word in source text -> panel opens (or updates content if already open)
- Click X, click scrim, or press Escape -> panel closes
- Click different word while open -> content updates with crossfade (no close/reopen)
- Loading state: shimmer placeholder matching content structure (reuse existing ShimmerLines component)
- Clicking a word that is part of an idiom group (any word in the group) opens the expression definition for the full idiom, not a single-word definition

**Error states:**
- API failure (network error, 500): panel shows brief error message with "Try again" button
- Unparseable LLM response: panel shows partial content if any fields parsed, or error message
- Rate limited (429): panel shows "Please wait a moment" message

### Animation

- Slide-in: ~200ms ease-out
- Slide-out: ~150ms ease-in (exit faster than enter)
- Content update: crossfade ~150ms
- Respects `prefers-reduced-motion` (app has `useReducedMotion` hook)

## Caching

No caching in v1. Every click triggers a fresh LLM call. Caching (cross-user PostgreSQL cache for context-independent definitions, personal vocabulary log in IndexedDB) deferred to a future iteration.

## Future Enhancements (not in scope)

- Cross-user definition cache (PostgreSQL, keyed by source+alignment+lang, only for definitions without NOTEs)
- Personal vocabulary log (IndexedDB, every click with book context — doubles as local cache and future review/flashcard feature)
- Anki export from vocabulary log
- Click-through from synonyms to their own definitions
