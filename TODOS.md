# TODOS

Items deferred from the Knowledge Layer feature (CEO review 2026-03-24).

## P1 — Next after Knowledge Layer ships

### L1→L2 Replacement in Translation Column
- **What:** Replace known English translations with their L2 equivalents in the translation column. Words with retention R > 0.85 show in the target language; words below stay in English. The translation column gradually becomes L2 text.
- **Why:** Most powerful visual proof of vocabulary growth. The learner's eye, when it darts to L1 for help, increasingly finds L2 words there. Trains learners to stop relying on L1.
- **Depends on:** Retention-based knowledge model (provides continuous R value for safe replacement thresholds).
- **Effort:** M (human ~3 weeks / CC ~3-4 days)
- **Note:** Applies to the chain route (L2-monolingual definitions) and any future alignment-based re-implementation. Still valid.

### Word List Import (Anki/CSV/LingQ)
- **What:** Import vocabulary lists from external sources. Seed the knowledge model with words the learner already knows from other tools. Format detection, conflict resolution with existing vocabulary data.
- **Why:** Users switching from LingQ or Anki have existing vocabulary investments. Import reduces cold-start problem for the knowledge model.
- **Depends on:** Vocabulary store schema stable.
- **Effort:** M (human ~3 weeks / CC ~3-4 days)

### Batch Translate Entire Book (Offline Prep)
- **What:** "Download for offline" style button that pre-translates the entire book (or remaining pages). Queue-based, runs in background with progress indicator. For users who want to read on a plane or in areas without connectivity.
- **Why:** Auto-translate handles the normal reading flow (current + next 2 pages), but some users want to pre-translate 100+ pages before going offline. This is a power-user feature, not a launch blocker.
- **Depends on:** Auto-translation queue (provides the queue infrastructure to build on).
- **Effort:** S (human ~1 week / CC ~1-2 days) — reuses queue, just adds a "translate all" entry point + progress UI.
- **Note:** Local-first architecture makes this more relevant — translated pages can be cached in IndexedDB for offline reading.

## P2 — Future roadmap

### Model Parameter Validation
- **What:** Log retention model parameters (BASE_STABILITY, spacing bonus, negative signal weights) alongside user engagement metrics (pages read, lookups/session). Enable parameter tuning via config. Correlate settings with learning outcomes.
- **Why:** The retention model has 8+ interacting parameters. Without instrumentation, you'll never know which parameters do useful work vs. which are noise.
- **Depends on:** Retention model + real users providing data.
- **Effort:** S (human ~1 week / CC ~1-2 days)
- **Note:** PostHog removed — use local metrics or a different analytics backend when needed.

### SRS / Spaced Repetition
- **What:** Lightweight post-reading review using cloze deletion in original sentence contexts. Interleaved task types (L1→L2, L2→L1, cloze, multiple-choice). Frequency-based prioritization — words in the 2-7 encounter range get review priority.
- **Why:** Research confirms deliberate review is ~4x faster per word-hour than incidental acquisition. But must feel like a natural continuation of reading, not a test (Day & Bamford warning about extensive reading becoming intensive).
- **Depends on:** Knowledge layer + vocabulary dashboard.
- **Effort:** L (human ~6 weeks / CC ~1 week)

### Hybrid L1/L2 Definitions
- **What:** Make click-to-define proficiency-sensitive. High-frequency words get brief L2 definitions, low-frequency/abstract words get L1 translations. Pushes B1-B2 learners to stay in L2 processing.
- **Why:** Research (Kim, Lee, & Lee 2024) shows L1 gloss advantage is smaller for intermediate learners. Hybrid approach better matches psycholinguistic models of intermediate processing.
- **Depends on:** Knowledge layer + word frequency data.
- **Effort:** S-M (human ~2 weeks / CC ~2-3 days)

### L2-Primary View Mode
- **What:** New view mode showing only L2 text, click any word for L1 translation. Single-column layout.
- **Why:** Research Layer 1 — the optimal display for advanced readers. Natural graduation endpoint after opacity fading has removed most L1 text.
- **Depends on:** Knowledge layer. Deferred in favor of opacity fading in side-by-side view.
- **Effort:** M (human ~3 weeks / CC ~3-4 days)

### Text Difficulty Assessment
- **What:** Analyze text difficulty using word frequency lists and the learner's vocabulary. Show estimated difficulty per book in the library. Recommend books at the right level.
- **Why:** Research says text leveling is highest-leverage — but parallel text already compensates by raising functional coverage to ~90%. Lower priority than it would be for a monolingual reader.
- **Depends on:** Knowledge layer + word frequency data.
- **Effort:** M (human ~3 weeks / CC ~3-4 days)
