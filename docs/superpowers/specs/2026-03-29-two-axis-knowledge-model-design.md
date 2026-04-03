# Two-Axis Knowledge Model

**Date:** 2026-03-29
**Branch:** feature/academic
**Status:** Design approved, pending implementation

## Problem

The current retention model conflates "how recently you saw a word" with "how well you know it." A single R value (Ebbinghaus decay) gives R≈1.0 for any word just seen, regardless of whether the user has encountered it once or a hundred times. This causes sentences to blur immediately after page load (everything looks "known"), words to register as known after minimal exposure, and no meaningful distinction between passive familiarity and genuine acquisition.

The `KnowledgeState` type (`unknown | learning | known`) derived from R doesn't help the app make decisions — `learning` just means "R is between 0.2 and 0.7," which could be a word seen once yesterday or studied 20 times over a month.

## Research Foundation

This design draws on:

- **Bjork's Storage/Retrieval Strength framework:** Storage strength (how deeply embedded) and retrieval strength (how accessible right now) are independent dimensions. High retrieval with low storage = "just saw it" (fragile). High storage with low retrieval = "knew it well, needs refreshing."
- **FSRS (Anki):** Separates Stability, Retrievability, and Difficulty — three dimensions, not one.
- **Duolingo's Half-Life Regression:** Tracks encounter history per word (`history_seen`, `history_correct`), learns a half-life that grows with practice.
- **Hulstijn & Laufer's Involvement Load Hypothesis:** Passive exposure (word on page) produces weaker retention than active search (click-to-define) or evaluation (hover to consider meaning).
- **Webb 2007, Waring & Takaki 2003:** 8-10 encounters for form-meaning recognition in reading context. 15-20+ for meaning recall. Even 15-18 encounters yield only 6% meaning recall at 3 months without re-encounter.
- **Hu & Nation 2000:** 95% vocabulary coverage is the minimum for reading comprehension; 98% is optimal.

## Solution: Two-Axis Model

Replace the single R-value model with two independent axes per word:

### Axis 1: Familiarity (0-100, cumulative)

Answers: "How deeply have you learned this word?"

Derived from existing encounter/engagement counts — not stored as a separate field. Deterministic computation from history means no sync conflicts across devices.

```
familiarity = min(100,
  encounterCount * 1      // passive: word appeared on a page
  + lookupCount * 5        // active: user clicked to define
  + hoverCount * 3         // active: user paused 750ms+
  - correctionCount * 3    // negative: user needed help on a "known" word
)
```

Familiarity does not decay over time. Bjork's storage strength research shows structural memory traces are durable. Time-based forgetting is handled by the retention axis.

Familiarity does decrease via negative correction signals — when the system blurs a sentence (thinks the user knows the words) and the user hovers or clicks a word anyway, that's evidence the familiarity score was too high.

### Axis 2: Retention (0-1, volatile)

Answers: "Can you recall this word right now?"

Exponential decay forgetting curve. Stability grows with familiarity — well-learned words decay slower.

```
S = BASE_STABILITY * (1 + familiarity / 10) ^ 1.5
R = e^(-(elapsed / S))
```

Where `BASE_STABILITY = 86400000` (1 day in ms), `elapsed = now - lastSeen`.

| Familiarity | Stability | R drops below 0.7 after |
|---|---|---|
| 0 | 1 day | ~9 hours |
| 25 | 6.5 days | ~2.3 days |
| 50 | 14.7 days | ~5 days |
| 75 | 24.7 days | ~9 days |
| 100 | 36.5 days | ~13 days |

These parameters are initial estimates based on SM-2 interval growth patterns. They should be tuned from real usage data.

### Scaffolding Decision

A sentence's L1 translation is blurred when:
```
coverage >= 0.85 (85% of counted tokens are "known")
```

A token counts as "known" when:
```
familiarity >= tierThreshold AND retention >= 0.7
```

## Frequency Tiers

### Data Source

Hermit Dave's FrequencyWords — OpenSubtitles 2018 corpus, CC BY-SA 4.0 license. Top 5000 words per language, shipped as static JSON maps (`{ word: rank }`). ~80KB per language, ~400KB total.

Languages: Dutch (nl), German (de), Spanish (es), French (fr), Italian (it).

### Cleaning

Before shipping, filter the raw frequency lists:
- Remove entries containing digits, dots, URLs, or non-letter characters
- Whitelist known single-character words per language (e.g., Spanish "a", "y", "o"; Italian "e", "è"; French "à")
- Re-rank to fill gaps after filtering

### Tier Definitions

| Tier | Rank | Active path threshold | Passive path (no engagement) |
|---|---|---|---|
| 1 (top 500) | 1-500 | 15 familiarity points | 5 encounters, 2+ sessions |
| 2 (top 2000) | 501-2000 | 25 familiarity points | 10 encounters, 3+ sessions |
| 3 (top 5000) | 2001-5000 | 35 familiarity points | 15 encounters, 3+ sessions |
| 4 (unranked, engaged) | Beyond 5000 | 50 familiarity points | 20 encounters, 4+ sessions |

### Passive Path

When a word has been encountered N+ times across M+ sessions with zero hovers and zero lookups ever, the user is demonstrating fluent recognition by consistently not pausing. The word is auto-promoted: its effective familiarity is set to the tier's active-path threshold.

Rationale: the Involvement Load Hypothesis in reverse — zero "need" to search for meaning indicates existing knowledge. Conservative thresholds ensure beginners don't get false promotions.

### Active Path

Familiarity accumulates via weighted points (passive=1, hover=3, click=5) until it crosses the tier's threshold. Words with any engagement (hover or click) never use the passive path — they follow the active path exclusively.

## Handling Edge Cases

### Proper Nouns and Names

Character names, place names, and other proper nouns appear frequently in books but are not vocabulary to learn. They are typically not in the frequency list.

Coverage treatment for unranked words:

| State | Coverage treatment |
|---|---|
| Not in frequency list, zero encounters | Count as **unknown** (conservative) |
| Not in frequency list, 3+ passive encounters, zero engagement | **Skip** (neutral — doesn't affect coverage) |
| Not in frequency list, has any engagement (hover/click) | Track as **Tier 4** |

A character name appearing on every page hits the "3+ passive, no engagement" threshold quickly and gets skipped — it never blocks scaffolding. A genuinely unknown rare word the user clicks on enters Tier 4 tracking.

### Idioms and Expressions

Already tracked separately (`type: 'expression'` in VocabEntry). Expression detection runs during alignment and identifies multi-word idioms.

Sentence-level scaffolding operates at the individual word level only. If the component words of an idiom are individually familiar, the sentence may blur — but the user can hover to peek the translation and click the idiom for its definition. This registers as a negative correction on the component words and builds familiarity for the expression through the active path.

### New Users / New Books

No vocabulary data → all words have zero familiarity → all sentences visible. Full scaffolding for beginners, identical to today.

### High-Coverage Pages

When a page has very high coverage (>95% known words), most sentences blur. The user reads primarily in L2 with hover-to-peek as a fallback. This is the target state for intermediate-to-advanced learners.

## Negative Correction Signals

When the system blurs a sentence and the user still needs help:

- **Hover 750ms+ on a word in a blurred sentence:** `correctionCount += 1` (reduces familiarity by 3 points)
- **Click-to-define on a word in a blurred sentence:** `correctionCount += 1` (reduces familiarity by 3 points, net effect: +5 lookup - 3 correction = +2)

The normal hover/click signals still fire simultaneously (hoverCount/lookupCount increment, feeding the retention model). The correction count specifically tracks "the system overestimated this word."

This creates a self-correcting feedback loop:
1. Word reaches familiarity threshold → sentence blurs
2. User struggles, hovers/clicks → familiarity decreases
3. Next visit, sentence unblurs → user gets scaffolding back
4. More genuine encounters → familiarity climbs again, this time accurately

## VocabEntry Changes

```typescript
interface VocabEntry {
  // Existing — unchanged
  surfaceForm: string;
  language: string;
  lemma?: string;
  type: 'word' | 'expression';
  encounterCount: number;
  encounterTimestamps: number[];
  lookupCount: number;
  lookupTimestamps: number[];
  hoverCount: number;
  hoverTimestamps: number[];
  bookIds: string[];
  firstSeen: number;
  lastSeen: number;
  lastLookup?: number;
  lastContext?: string;

  // New
  correctionCount: number;      // negative signals: help needed on "known" word
  frequencyTier: 1 | 2 | 3 | 4 | null;  // from static frequency list, null = unranked
  // frequencyTier is set once on first encounter (recordPageEncounters or recordLookup)
  // by looking up the word in the static frequency JSON for its language.
  // Once set, it never changes.
}
```

## KnowledgeState

```typescript
type KnowledgeState = 'unknown' | 'recognized' | 'known';
```

- **unknown:** familiarity below tier threshold, no passive path qualification
- **recognized:** familiarity at/above tier threshold (eligible for scaffolding)
- **known:** recognized AND retention >= 0.7 (sentence actually blurs)

The vocabulary page displays familiarity as a progress bar (0-100) and retention as a percentage.

## Retention Formula Simplification

### Removed
- `spacingBonus` calculation — spacing quality is implicitly captured by session count feeding into familiarity via encounter count
- Negative signal stability penalties — negative signals now reduce familiarity directly, which reduces stability naturally through the `(1 + familiarity/10)^1.5` factor
- `encounterFactor = log2(encounterCount + 1)` — replaced by familiarity-based stability scaling

### Kept
- Lemma aggregation for timestamps (inflections share encounter evidence)
- Exponential decay formula
- `BASE_STABILITY_MS = 86400000` (1 day)

## Data Flow

```
Page loads
  |
  v
recordPageEncounters(tokens, language, bookId, pageIndex)
  -> encounterCount++ for each unique token
  -> encounterTimestamp appended (one per session)
  -> recomputeRetentionCache(tokens, language)
  |
  v
For each token on page:
  1. Look up frequencyTier from static JSON (cache on first load)
  2. Compute familiarity from counts
  3. Check passive path eligibility
  4. Compute R from familiarity-scaled stability
  5. Store in retentionCache + familiarityCache
  |
  v
For each sentence in PageView:
  coverage = computeSentenceCoverage(tokens, language, caches)
  shouldBlur = coverage >= 0.85
  |
  v
  +--> blurred: user hovers source sentence → unblur (temporary)
  |      +--> hover >= 1500ms: sticky reveal (permanent for page visit)
  |      +--> user hovers/clicks individual word:
  |             if word was above scaffolding threshold:
  |               correctionCount++ (negative signal)
  |
  +--> visible: rendered normally
```

## Database Migration

Add to `word_encounters` PostgreSQL table:
- `correctionCount integer NOT NULL DEFAULT 0`
- `frequencyTier smallint` (nullable, 1-4)

Backfill `frequencyTier` from frequency lists for existing entries.

## Files Changed

| File | Change |
|------|--------|
| `webapp/src/types/vocabulary.ts` | Add `correctionCount`, `frequencyTier` to VocabEntry. Update KnowledgeState type. |
| `webapp/src/lib/vocabularyUtils.ts` | Replace retention formula. Add `computeFamiliarity()`. Update `computeSentenceCoverage()` to use familiarity + retention + frequency tiers + passive path + name skipping. Remove spacingBonus, encounterFactor, negative signal penalties. |
| `webapp/src/store/vocabularyStore.ts` | Add `familiarityCache` alongside `retentionCache`. Load frequency tier data. Update `recomputeRetentionCache()` to populate both caches. Add correction signal logic to `recordHover`/`recordLookup`. |
| `webapp/src/app/reader/components/PageView.tsx` | Subscribe to `familiarityCache`. Update coverage computation. |
| `webapp/src/app/reader/components/AlignedSentence.tsx` | Pass scaffolding context for correction signals (is this word above threshold?). |
| `webapp/src/app/reader/hooks/useHoverSignal.ts` | Fire correction signal when hovering a word that was above scaffolding threshold. |
| `webapp/src/app/vocabulary/page.tsx` | Display familiarity bar + retention %. Update filters for new KnowledgeState values. |
| `webapp/src/lib/db/schema.ts` | Add `correctionCount`, `frequencyTier` columns. |
| `webapp/src/lib/db/actions.ts` | Sync correctionCount and frequencyTier. |
| `webapp/src/lib/db.ts` | Ensure IndexedDB migration for new VocabEntry fields. |
| `webapp/public/data/freq-nl.json` (new) | Dutch frequency map (top 5000) |
| `webapp/public/data/freq-de.json` (new) | German frequency map |
| `webapp/public/data/freq-es.json` (new) | Spanish frequency map |
| `webapp/public/data/freq-fr.json` (new) | French frequency map |
| `webapp/public/data/freq-it.json` (new) | Italian frequency map |
| `webapp/src/lib/__tests__/vocabularyUtils.test.ts` | Tests for new familiarity computation, coverage with tiers, passive path, name skipping. |
| `webapp/src/store/__tests__/vocabularyStore.test.ts` | Tests for correction signals, familiarity cache. |

## What Stays Unchanged

- Sentence-level scaffolding blur/unblur UX (hover-to-peek, sticky reveal at 1500ms)
- Scaffolding coverage threshold (0.85)
- Session dedup (one encounter per page per session)
- IndexedDB persistence + PostgreSQL sync architecture
- Hover signal threshold (750ms for useHoverSignal)
- Expression/idiom detection pipeline
- Click-to-define feature
- Interlinear view (no scaffolding blur)
