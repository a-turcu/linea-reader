# CLAUDE.md

## Mission

Linea helps language learners assimilate vocabulary through extensive reading. Think of it as **subtitles for reading** — translations and word alignments let users start reading real texts earlier in their learning journey, building vocabulary naturally through context.

**Our goals:**
- Get learners reading real texts faster and more confidently after starting a new language
- Provide translations and word-level alignments that support comprehension without interrupting flow
- Deliver a smooth, polished reading experience above all else

**Smooth user experience is paramount.** Every feature, interaction, and design decision should serve the reader. If something feels clunky, slow, or distracting, it's a bug. Claude should prioritize UX quality in all development work — fast interactions, clean transitions, minimal friction, and a UI that stays out of the reader's way.

## Product Direction

**Adaptive learning engine.** Linea should know what the user knows. Today every page looks the same whether it's the reader's first or 200th. The translation column should respond to the reader's growing vocabulary — unknown words stand out at full opacity while known words fade. The goal: "subtitles that learn."

**Reading-first, not study-first.** Linea is a reading tool, not a study tool. Features that pull the user out of reading (lengthy tutorials, batch size pickers, quota badges in the reader) are friction. Learning happens invisibly *while* reading, not as a separate activity. The reading must never stop feeling like reading.

**Progressive scaffolding.** Translations don't disappear — they fade. Per-word opacity in the L1 (translation) column dims known words so the reader's eye is naturally drawn to the words they don't know yet. Idioms/expressions are the last to fade. The side-by-side layout stays forever.

**Beachhead market: immersion readers.** The target user is an A2-B1 learner in the extensive reading / immersion community (Refold, r/languagelearning). These learners already believe in reading native content early — Linea gives them a better tool. No need to convince them reading works.

**Vocabulary as a visible layer.** A `/vocabulary` dashboard makes invisible learning visible — word counts, knowledge states, expression tracking, export to Anki/CSV. Coverage indicators show reading progress. But all of this is secondary to the reading experience itself.

### Recent Direction (May 2026): Toward L2-Monolingual Reading

We are exploring removing always-on English sentence translations in favor of **on-demand, L2-monolingual word support** — the `no-translation` direction. The thesis: a permanent translation column trains learners to read English while glancing at L2, not the other way around. Real comprehension growth comes from staying inside the target language as much as possible.

**The "chain" replaces the translation column.** When a learner clicks a word, a single Groq call (`/api/chain`, `gpt-oss-120b`) returns a learner's-dictionary entry written entirely in L2:
- POS + inflected forms (plural for nouns, simple past + past participle for verbs)
- A2–B1-vocabulary definition (8–18 words, COBUILD/Longman/Van Dale NT2 style)
- L2 synonyms
- L2 example sentences
- A cloze of the source sentence with the headword blanked
- An in-context L1 word (the *only* English in the entry, last-resort fallback)

The reveal is progressive: cloze → definition → synonyms → examples → L1 word, so the learner has a chance to recover meaning monolingually before falling back to English.

**Cache:** chains are cached in Upstash Redis by `(lang, lemma)` under `chaincache:v2:*` (`webapp/src/lib/chainCache.ts`).

**Mockup:** `/mockup` is the design playground for the chain UI and model comparison (`gpt-oss-120b` vs `llama-3.3-70b`).

**Status:** in-flight on the `no-translation` branch. The existing translation/alignment/idiom pipeline still runs; the chain is being prototyped alongside it. If this direction lands, the L1 translation column, alignment, and idiom-detection passes are all candidates for removal.

## Project Overview

Linea (readlinea.com) is a **Next.js webapp** (primary) with a **Chrome extension** (secondary). Supports Dutch, Italian, French, German, and Spanish → English.

**Infrastructure:**
- **Groq LLM (Llama 3.3-70B)**: Sentence splitting and translation (via Vercel functions)
- **Groq LLM (gpt-oss-120b)**: Word alignment, expression/idiom detection, word definitions
- **Supabase**: Auth, PostgreSQL, file storage
- **Vercel**: Webapp hosting + serverless functions
- **Upstash Redis**: Rate limiting, quota tracking, definition caching
- **Lemon Squeezy**: Subscriptions (Free: 50 pages/month, Pro: unlimited)
- **PostHog**: Analytics | **Sentry**: Error monitoring

### Groq Paid Tier Limits

| Model | Requests/min | Tokens/min |
|-------|-------------|------------|
| llama-3.3-70b-versatile | 1,000 | 300K |
| openai/gpt-oss-120b | 1,000 | 250K |

TPM pacing is implemented in the auto-translate queue to stay within these limits.

## Architecture

```
reader/
├── webapp/                # Next.js Web Application (PRIMARY)
│   ├── src/
│   │   ├── app/           # Next.js app router pages
│   │   │   ├── reader/    # Reader page, components, and hooks
│   │   │   ├── library/   # Book library page and components
│   │   │   ├── vocabulary/# Vocabulary dashboard
│   │   │   ├── login/     # Login page (Supabase auth)
│   │   │   ├── signup/    # Sign up with email verification
│   │   │   ├── settings/  # Account settings, data export, deletion
│   │   │   ├── reset-password/
│   │   │   ├── auth/      # OAuth callback handler
│   │   │   └── api/       # Vercel functions (translate, align, define, lemmatize, detect-idioms)
│   │   ├── components/    # Shared components
│   │   ├── services/      # API clients (translation, definition)
│   │   ├── store/         # Zustand stores (reader, settings, hover, library, vocabulary, definition)
│   │   ├── lib/           # Utilities, database, cloud integrations
│   │   │   ├── translation/  # Groq translation, LLM alignment, idiom detection
│   │   │   ├── db/        # Drizzle ORM schema + server actions
│   │   │   └── supabase/  # Supabase client + storage
│   │   └── types/         # TypeScript types
│   └── package.json
├── extension/             # Chrome Extension (Manifest V3) — secondary
├── server/                # FastAPI backend (DEPRECATED — reference only)
├── experiments/           # Research & benchmarks (alignment, translation)
├── tests/                 # Automated tests
├── notes/                 # Development notes and planning
└── data/                  # Sample EPUB files for testing
```

## Terminology

**Legacy field name**: The codebase uses `t4t` as the field name for translations (from an older "thought-for-thought" naming convention). When reading code, `t4t` = translation.

## Database (PostgreSQL + Drizzle ORM)

Schema in `webapp/src/lib/db/schema.ts`:

| Table | Purpose |
|-------|---------|
| `books` | Shared book metadata (title, author, language, hash, format, paragraphCount, coverUrl) |
| `userBooks` | Per-user book state (lastPage, timestamps) |
| `translationRecords` | Cross-user translation caching (bookId, paragraphIndex, translatedAt, alignedAt) |
| `wordEncounters` | Per-user vocabulary tracking (lemma, encounters, lookups, hovers, frequency tier, sightings jsonb) |
| `subscriptions` | Lemon Squeezy subscription state (userId, status, currentPeriodEnd) |
| `defaultBooks` | Pre-loaded sample books for new users |
| `dismissedDefaultBooks` | Tracks which default books a user has dismissed |

## Translation Pipeline

Translation and alignment run as **Vercel functions** using Groq LLM. The prompt outputs pipe-delimited format: `1. [source] ||| [translation]`.

**Three-phase auto-translation**: The `TranslationQueue` (`app/reader/hooks/useTranslationQueue.ts`) orchestrates:
1. **Translate** — Groq Llama splits into sentences and translates
2. **Align** — Groq gpt-oss-120b adds word-level alignments
3. **Enrich** — Two-pass idiom detection (detect + verify)

Each phase runs independently — users see text immediately, then alignment highlights, then idiom groups. The queue auto-translates the current page + lookahead pages on page turn.

**Learner-friendly prompt**: Translations mirror source structure and prefer cognates. Idioms are translated as proper equivalents (not word-by-word).

**Word definitions** (legacy `/define`): Click any word → LLM-generated English definition with examples and synonyms. Cached in Redis by dictionary lemma. Being superseded by the L2-monolingual **chain** (`/api/chain`) — see *Recent Direction* above.

**API routes** (`webapp/src/app/api/`): `/translate`, `/align-sentences`, `/detect-idioms`, `/define`, `/lemmatize`, `/chain` (new, L2-monolingual word entry)

## Knowledge Layer — Vocabulary Model

Tracks every word the learner encounters. Two underlying signals, one user-facing display.

### Underlying Model (familiarity + retention)

**Familiarity** (0-100): `encounters×1 + lookups×5 + hovers×3 - corrections×3 + manualAdjustment`

**Retention** (0-1): `R = e^(-elapsed / S)` where `S = BASE_STABILITY × (1 + familiarity/10)^1.5`, `BASE_STABILITY` = 1 day.

### Display Levels (1-5)

Computed by `computeDisplayLevel` in `lib/vocabularyUtils.ts`:

| Level | Label | Criteria |
|-------|-------|----------|
| 1 | New | familiarity < 5 AND no lookups |
| 2 | Seen | familiarity < 20 |
| 3 | Learning | familiarity < 40, OR retention < 0.4 |
| 4 | Familiar | familiarity < 60, OR retention < 0.7 |
| 5 | Known | familiarity >= 60 AND retention >= 0.7 |

**Passive path**: High-frequency words (with frequency tier) that meet encounter + session thresholds without lookups/hovers get a floor of level 4 (R >= 0.7) or level 3 (fading).

**Scaffolding**: Sentences with 85%+ known words have translations blurred. Hover to reveal. Level 4+ words are candidates for reduced scaffolding.

## Language Support

Dutch, Italian, French, German, Spanish → English.

## Test Data

Sample EPUB files in `data/`:
- `Oorlogswinter (Terlouw Jan) (Z-Library).epub` — Dutch novel (17 TOC items, 1619 paragraphs)
- `Koch, Herman - Het Diner (2010) - libgen.li.epub` — Dutch novel
- `input_no_titles.txt` — Plain text test file

## Development

```bash
cd webapp && npm install && npm run dev  # http://localhost:3000
```

## Coding Conventions

- **Red/Green TDD for new features**: Write a failing test first (Red), then write the minimum code to make it pass (Green), then refactor.

## Git Conventions

- Do NOT add `Co-Authored-By` lines to commit messages
- Do NOT add "Generated with Claude Code" lines to pull request descriptions
- Always commit and push after completing a new feature

## Git Worktrees

Worktree directory: `.worktrees/` (project-local, hidden). Already in `.gitignore`.

## gstack

Use the `/browse` skill from gstack for all web browsing. Never use `mcp__claude-in-chrome__*` tools.

### Available skills

- `/office-hours` — YC-style brainstorming and idea validation
- `/plan-ceo-review` — CEO/founder-mode plan review
- `/plan-eng-review` — Engineering manager plan review
- `/plan-design-review` — Designer's eye plan review
- `/design-consultation` — Design system and brand guidelines
- `/review` — Pre-landing PR code review
- `/ship` — Ship workflow (tests, review, PR)
- `/land-and-deploy` — Merge, deploy, and verify production
- `/canary` — Post-deploy canary monitoring
- `/benchmark` — Performance regression detection
- `/browse` — Headless browser for QA and site testing
- `/qa` — Systematic QA testing with bug fixes
- `/qa-only` — QA testing report only (no fixes)
- `/design-review` — Visual QA and design polish
- `/setup-browser-cookies` — Import browser cookies for authenticated testing
- `/setup-deploy` — Configure deployment settings
- `/retro` — Weekly engineering retrospective
- `/investigate` — Systematic debugging with root cause analysis
- `/document-release` — Post-ship documentation update
- `/codex` — OpenAI Codex second opinion
- `/cso` — Security audit and threat modeling
- `/autoplan` — Auto-review pipeline (CEO + design + eng)
- `/careful` — Safety guardrails for destructive commands
- `/freeze` — Restrict edits to a specific directory
- `/guard` — Full safety mode (careful + freeze)
- `/unfreeze` — Clear freeze boundary
- `/gstack-upgrade` — Upgrade gstack to latest version
