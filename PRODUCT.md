# PRODUCT.md — Linea

## Users

**Primary:** Advanced L2 learners who read for pleasure. They have 1–3 years of formal study or 6+ months of immersion. They read real books, not graded readers. They want to build vocabulary through natural exposure, not drill flashcards. They read slowly, intentionally, and care about comprehension.

**Secondary:** Casual learners who enjoy reading but get frustrated by constant dictionary lookups. They want enough help to stay in the flow.

**Not our users:** Beginners who need syllable-by-syllable support, students cramming for exams, or people who want to watch videos.

## Product Purpose

Linea is a reading app for people who want to read books in their second language without constantly switching to a dictionary. You import an ebook, read it in the app, and tap any word you don't know. Linea gives you the definition, an example sentence, and a fill-in-the-blank exercise — then, on request, shows the L1 translation. Words you look up are tracked in your vocabulary list. The reading surface is the product. The chrome disappears.

## Strategic Principles

1. **The book is the interface.** No navigation clutter while reading. No sidebars, no toolbars, no progress bars.
2. **Monolingual by default.** You read in L2. Translations are earned on demand, one word at a time, three stages deep.
3. **No translation column.** The old model (source + translation side-by-side) is abandoned. It creates dependency, not learning.
4. **Active recall over passive reading.** Tap to reveal. Advance stages to test understanding. The vocabulary list is the only ongoing artifact.
5. **Warm, literary, serious.** This is not Duolingo. It does not celebrate your progress. It respects your attention.

## Anti-References

- Duolingo, Babbel, Pimsleur — gamified, drill-based, not reading-first
- Readlang, LingQ, Beelinguapp — side-by-side translation, "learner" identity
- Kindle (with translation popup disabled), Bookwise — not language-learning-aware

## Brand Tone

Quiet, literary, confident. The app should feel like a well-designed book, not a SaaS product. Copy is sparse, direct, and never cute. No onboarding celebration screens. No "Great job!" feedback. Just the text.

## Key Features

- **Import ebooks** (EPUB, TXT) — language auto-detected
- **Single-column reader** — tap any word to open chain card
- **Chain card** — definition, example, L1 translation in three progressive stages
- **Vocabulary list** — words looked up this session, exportable
- **Dark/light mode** — warm amber palette, no blue light
- **Font control** — Literata body, adjustable size

## What We Don't Do

- No AI voice, no pronunciation scoring
- No spaced repetition, no vocabulary quizzes
- No social features, no reading streaks
- No community translations
- No PDF support
- No offline-first (data stays on device via IndexedDB; chain API requires network)
