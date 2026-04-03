# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Mission

Linea helps language learners assimilate vocabulary through extensive reading. Think of it as **subtitles for reading** — translations and word alignments let users start reading real texts earlier in their learning journey, building vocabulary naturally through context.

**Our goals:**
- Get learners reading real texts faster and more confidently after starting a new language
- Provide translations and word-level alignments that support comprehension without interrupting flow
- Deliver a smooth, polished reading experience above all else

**Smooth user experience is paramount.** Every feature, interaction, and design decision should serve the reader. If something feels clunky, slow, or distracting, it's a bug. Claude should prioritize UX quality in all development work — fast interactions, clean transitions, minimal friction, and a UI that stays out of the reader's way.

## Project Overview

Linea (readlinea.com) exists as both a **Next.js webapp** (primary) and a **Chrome extension** (secondary). Currently supports Dutch, Italian, French, German, and Spanish to English translation.

The application uses:
- **Groq LLM (Llama 3.3-70B)**: Sentence splitting and translation (via Vercel functions)
- **Groq LLM (gpt-oss-120b)**: LLM-based word alignment, expression/idiom detection, and word definitions
- **Supabase**: Authentication, PostgreSQL database, and file storage
- **Lemon Squeezy**: Subscription/payment processing
- **Upstash Redis**: Rate limiting, monthly quota tracking, and definition caching
- **PostHog**: Privacy-friendly analytics and beta usage tracking
- **Sentry**: Error monitoring

### Groq Paid Tier Limits

We use Groq's paid tier. Current rate limits for the models we use:

| Model | Requests/min | Requests/day | Tokens/min | Tokens/day |
|-------|-------------|-------------|------------|------------|
| llama-3.3-70b-versatile | 1,000 | 500K | 300K | No limit |
| openai/gpt-oss-120b | 1,000 | 500K | 250K | No limit |

TPM pacing is implemented in batch translation to stay within these limits.

## Architecture

```
reader/
├── webapp/                # Next.js Web Application (PRIMARY)
│   ├── src/
│   │   ├── app/           # Next.js app router pages
│   │   │   ├── reader/    # Reader page and components
│   │   │   │   ├── page.tsx
│   │   │   │   ├── components/
│   │   │   │   └── hooks/     # Reader-specific hooks
│   │   │   ├── library/   # Book library page and components
│   │   │   ├── login/     # Login page (Supabase auth)
│   │   │   ├── signup/    # Sign up page with email verification
│   │   │   ├── settings/  # Account settings, data export, account deletion
│   │   │   ├── privacy/   # Privacy policy (static)
│   │   │   ├── terms/     # Terms of service (static)
│   │   │   ├── auth/      # OAuth callback handler
│   │   │   └── api/       # Vercel function routes + webhook handlers
│   │   ├── components/    # Shared components
│   │   ├── services/      # Translation service client
│   │   ├── store/         # Zustand stores (reader, settings, hover, library)
│   │   ├── lib/           # Utilities, database, cloud integrations
│   │   │   ├── translation/  # Groq translation, LLM alignment, content detection
│   │   │   ├── db/        # Drizzle ORM schema + server actions
│   │   │   └── supabase/  # Supabase client + storage utilities
│   │   └── types/         # TypeScript types
│   └── package.json
├── server/                # FastAPI backend (DEPRECATED — kept for reference)
│   ├── server.py          # Legacy server with spaCy + SimAlign
│   ├── Dockerfile
│   ├── pyproject.toml
│   └── .env               # API keys (gitignored)
├── extension/             # Chrome Extension (Manifest V3) - secondary
│   ├── manifest.json
│   ├── background/        # Service worker for API routing
│   ├── content/           # Content script + CSS
│   ├── services/          # Translation service
│   ├── utils/             # Tokenizer, alignment client
│   ├── prompts/           # LLM prompts
│   └── popup/             # Extension popup UI
├── simalign/              # SimAlign Python library (legacy, unused)
│   └── simalign/          # Core alignment algorithm
├── experiments/            # Research & benchmarks
│   ├── simalign/          # SimAlign alignment experiments (Python)
│   ├── llm-alignment/     # LLM alignment experiments (TypeScript)
│   └── llm-translation/   # LLM translation pipeline experiments
├── tests/                 # Automated tests
│   └── sentence-splitting/# Sentence splitting test suite
├── notes/                 # Development notes and planning
└── data/                  # Sample EPUB files for testing
```

## Terminology

| Term | Description |
|------|-------------|
| **Source text** | The original, untranslated text in the target language (e.g. Dutch). Also called "original". |
| **Translation** | The natural, fluent sentence-level translation into the reader's language (e.g. English) |

**Legacy field name**: The codebase uses `t4t` as the field name for translations (from an older "thought-for-thought" naming convention). When reading code, `t4t` = translation.

## Authentication & Accounts

- **Supabase Auth** handles email/password authentication
- Sign up at `/signup` with email verification, login at `/login`
- OAuth callback at `/auth/callback` exchanges code for session
- Protected routes check `supabase.auth.getUser()` server-side
- Account settings at `/settings` — data export (JSON), account deletion

## Database (PostgreSQL + Drizzle ORM)

Schema in `webapp/src/lib/db/schema.ts`:

| Table | Purpose |
|-------|---------|
| `books` | Shared book metadata (title, author, language, hash, format, paragraphCount, coverUrl) |
| `userBooks` | Per-user book state (lastPage, translationHidden, timestamps) |
| `translationRecords` | Cross-user translation caching (bookId, paragraphIndex, translatedAt, alignedAt) |
| `subscriptions` | Lemon Squeezy subscription state (userId, status, currentPeriodEnd) |
| `defaultBooks` | Pre-loaded sample books for new users |
| `dismissedDefaultBooks` | Tracks which default books a user has dismissed |

Server actions in `webapp/src/lib/db/actions.ts`: book sync, user queries, data export, account deletion.

## Subscription & Quotas

- **Lemon Squeezy** handles payments — webhook at `/api/webhooks/lemon-squeezy`
- **Free tier**: 50 translated pages/month (tracked in Upstash Redis, key: `quota:${userId}:YYYY-MM`)
- **Pro tier**: Unlimited translations
- `QuotaBadge` component in library shows remaining quota

## Translation Pipeline

Translation and alignment run as **Vercel functions** (serverless), using Groq LLM for both. The prompt outputs a pipe-delimited format:

```
1. [source] ||| [translation]
2. [source] ||| [translation]
```

**Pipeline steps:**
1. Text truncated to max ~2600 words
2. Groq (Llama 3.3-70B) splits text into sentences and translates each in pipe-delimited format
3. Response parsed and matched back to original paragraphs
4. Tokens extracted using Unicode-aware tokenizer (`lib/translation/tokenizer.ts`)
5. Word alignment via Groq (gpt-oss-120b) LLM calls, or skipped for fast-path translation
6. Expression/idiom detection via two-pass LLM pipeline (detection + verification) during alignment
7. Results returned with tokens, alignment data, and expression groups (or null for fast-path)

**Learner-friendly prompt**: Translations mirror source structure and prefer cognates, making it easier for learners to see how the two languages correspond. Idioms are still translated as proper equivalents (not word-by-word).

**Two-phase translation**: Translation and alignment run as separate steps — fast LLM translation first, then alignment added later via `/api/align-sentences`. This gives users immediate readable text without waiting for alignment.

**Word definitions**: Click any word in the reader to see LLM-generated definitions with examples, synonyms, and usage context. Supports single words and multi-word expressions/idioms. Definitions are cached in Redis by lemma to avoid redundant LLM calls.

**Expression detection**: Two-pass LLM pipeline detects idiomatic expressions during alignment — first pass identifies candidates, second pass verifies to reduce false positives. Detected idiom groups are merged into alignment data and highlighted distinctly in the reader.

**Smart Translation Skipping**: When translating a range of pages, the system skips:
- Pages that are already fully translated ('complete' state)
- Individual paragraphs that already have translations

This prevents redundant API calls when re-translating partially completed content.

## Knowledge Layer — Vocabulary Model

The knowledge layer tracks every word the learner encounters and computes how well they know it. Two underlying signals, one user-facing display.

### Underlying Model (familiarity + retention)

**Familiarity** (0-100): accumulated engagement score.
```
familiarity = encounters×1 + lookups×5 + hovers×3 - corrections×3 + manualAdjustment
```

**Retention** (0-1): memory decay since last seen (Ebbinghaus-inspired).
```
S = BASE_STABILITY × (1 + familiarity/10)^1.5
R = e^(-elapsed / S)
```
Higher familiarity → slower decay. `BASE_STABILITY` = 1 day.

### Display Levels (1-5)

The vocabulary page shows a simplified 1-5 level computed directly from familiarity and retention (`computeDisplayLevel` in `vocabularyUtils.ts`):

| Level | Label | Criteria |
|-------|-------|----------|
| 1 | New | familiarity < 5 AND no lookups |
| 2 | Seen | familiarity < 20 |
| 3 | Learning | familiarity < 40, OR retention < 0.4 |
| 4 | Familiar | familiarity < 60, OR retention < 0.7 |
| 5 | Known | familiarity >= 60 AND retention >= 0.7 |

**Passive path override:** High-frequency words (with a frequency tier) that meet encounter + session thresholds without any lookups or hovers get a floor of level 4 (if R >= 0.7) or level 3 (if fading). This classifies common words the learner never needed help with.

**Manual promote/demote:** Users can adjust levels via up/down chevrons on the vocabulary page. This modifies `manualAdjustment` on the VocabEntry, which feeds into the familiarity formula. The adjustment is adaptive (one click always moves one visible level). Retention still decays naturally.

### Scaffolding

The knowledge layer drives translation scaffolding — fading or hiding translations for words the learner knows. Scaffolding decisions should correlate with the display levels (level 4+ words are candidates for reduced scaffolding).

### Key Files

| File | Purpose |
|------|---------|
| `lib/vocabularyUtils.ts` | `computeFamiliarity()`, `computeRetention()`, `computeDisplayLevel()`, passive path, tier thresholds |
| `store/vocabularyStore.ts` | Zustand store: encounter tracking, lookup recording, manual adjustment, server sync |
| `types/vocabulary.ts` | `VocabEntry` type with all signal fields |
| `app/vocabulary/page.tsx` | Vocabulary page UI: 3-column table (Word, Translation, Level), search, promote/demote |

## Webapp Structure (webapp/src/)

### Reader Components (app/reader/components/)

| File | Purpose |
|------|---------|
| `Reader.tsx` | Main reader component - pagination, translation management, keyboard nav |
| `PageView.tsx` | Side-by-side layout: source text (left) / translations (right) |
| `InterlinearView.tsx` | Interlinear layout: translations inline beneath source text |
| `InterlinearSentence.tsx` | Word-by-word interlinear display with smart line-aware translation distribution |
| `AlignedSentence.tsx` | Renders word-level alignments with hover interactions |
| `T4TOverlay.tsx` | Shows translations above source words (Shift hold or W key) |
| `TranslationCover.tsx` | Self-testing feature - hides translations to test comprehension |
| `TranslationModal.tsx` | Batch translation UI (translate 5, 10, 25, 50, or custom page ranges) |
| `TranslationProgress.tsx` | Real-time translation progress indicator |
| `TranslationPrompt.tsx` | Prompts user to translate when viewing untranslated pages |
| `PageNavigation.tsx` | Bottom navigation bar with page controls |
| `ReaderHeader.tsx` | Top header with view mode, translate, settings, fullscreen controls |
| `ShimmerLines.tsx` | Skeleton loading placeholder for untranslated content |
| `SidebarMenu.tsx` | Table of contents sidebar with active item tracking |
| `ReaderTutorial.tsx` | react-joyride onboarding tutorial with 7-step guided tour |

### Reader Hooks (app/reader/hooks/)

| File | Purpose |
|------|---------|
| `useAutoHide.ts` | Auto-hide/show header and footer on mouse hover |
| `useFullscreen.ts` | Fullscreen mode support |
| `useReducedMotion.ts` | Detects and respects prefers-reduced-motion media query |

### Library Components (app/library/components/)

| File | Purpose |
|------|---------|
| `BookGrid.tsx` | Grid display of imported books |
| `BookCard.tsx` | Individual book card with cover, metadata, and progress bar |
| `ImportDialog.tsx` | Book import UI (EPUB, TXT) |
| `DeleteConfirmDialog.tsx` | Confirmation dialog for book deletion |
| `DuplicateBookDialog.tsx` | Warning dialog when importing duplicate books |
| `QuotaBadge.tsx` | Displays free tier quota usage (X/50 pages) |
| `SignOutDialog.tsx` | Sign out confirmation modal |
| `WelcomeModal.tsx` | First-visit welcome modal for new users |

### Shared Components (components/)

| File | Purpose |
|------|---------|
| `FontSettingsPanel.tsx` | Font size, line height, font family controls |
| `Slider.tsx` | Reusable slider component |
| `PostHogProvider.tsx` | PostHog analytics initialization |
| `ThemeProvider.tsx` | Theme management (light/dark/system) |

### Services (services/)

| File | Purpose |
|------|---------|
| `translationService.ts` | API client: `translatePage()`, `translatePageFast()`, `alignTranslations()`, `detectContentStart()`, `defineWord()` |

### State Management (store/)

| File | Purpose |
|------|---------|
| `readerStore.ts` | Reader state with LRU cache (500 items max) for translations |
| `settingsStore.ts` | Font size, line height, font family, theme (light/dark/system) settings |
| `hoverStore.ts` | Hover state for alignment highlighting |
| `libraryStore.ts` | Book library state (persisted to localStorage) |
| `onboardingStore.ts` | Tutorial/onboarding state (welcome modal seen, tutorial completed) |

### Utilities (lib/)

| File | Purpose |
|------|---------|
| `db.ts` | IndexedDB storage using Dexie (books, content, translations) |
| `alignmentUtils.ts` | Converts alignment output to visual alignment groups (Union-Find), graded confidence |
| `pagination.ts` | Page boundary calculations |
| `epubParser.ts` | Full EPUB parsing with metadata, TOC, and cover extraction |
| `elementTypeDetector.ts` | Detects heading vs paragraph elements from HTML/EPUB structure |
| `tokenizer.ts` | Unicode-aware tokenization for alignment |
| `fileHash.ts` | Partial MD5 hashing for duplicate book detection |
| `svgToPng.ts` | SVG to PNG conversion for EPUB covers |
| `importErrors.ts` | Import error handling utilities |
| `tocMapping.ts` | TOC-to-paragraph mapping with active item detection |
| `analytics.ts` | PostHog analytics wrapper (init, track, identify) |
| `quota.ts` | Monthly translation quota tracking (Upstash Redis) |
| `rateLimit.ts` | Per-user (20/min) and per-IP (60/min) rate limiting |

### Database Layer (lib/db/)

| File | Purpose |
|------|---------|
| `schema.ts` | PostgreSQL schema (Drizzle ORM) — books, userBooks, translations, subscriptions |
| `drizzle.ts` | Drizzle ORM configuration |
| `actions.ts` | Server actions: book sync, user queries, data export, account deletion |
| `subscription-actions.ts` | Subscription status queries |

### Translation Layer (lib/translation/)

| File | Purpose |
|------|---------|
| `groqTranslate.ts` | Groq LLM translation with sentence splitting and response parsing |
| `llmAlign.ts` | LLM-based word alignment using Groq gpt-oss-120b with retry logic |
| `detectContentStart.ts` | Front-matter detection via LLM + deterministic TOC matching |
| `detectIdioms.ts` | Two-pass LLM pipeline for idiom/expression detection with verification |
| `defineWord.ts` | LLM-generated word and expression definitions |
| `tokenizer.ts` | Unicode-aware word tokenizer |

### Supabase Integration (lib/supabase/)

| File | Purpose |
|------|---------|
| `client.ts` | Browser-side Supabase client |
| `server.ts` | Server-side Supabase client |
| `storage.ts` | Supabase storage utilities |
| `book-storage.ts` | Book cover and content cloud storage |

### Types (types/)

| File | Purpose |
|------|---------|
| `translation.ts` | `SentenceTranslation`, `ParagraphTranslation`, `AlignmentGroup` |
| `book.ts` | `Book`, `BookContent`, `Paragraph` |

## Development

### Webapp

```bash
cd webapp

# Install dependencies
npm install

# Start development server (runs on http://localhost:3000)
npm run dev
```

Or from the root: `./start-webapp.sh`

### Server (deprecated — not needed for local development)

Translation and alignment now run as Vercel functions in the webapp. The FastAPI server in `server/` is kept for reference only.

### Chrome Extension

```bash
# Load unpacked extension from extension/ folder
# 1. Go to chrome://extensions/
# 2. Enable Developer mode
# 3. Click "Load unpacked" → select extension/ folder
# 4. After changes: click refresh icon on extension card
```

## Test Data

Sample EPUB files for testing are in `data/`:
- `Oorlogswinter (Terlouw Jan) (Z-Library).epub` — Dutch novel (17 TOC items, 1619 paragraphs)
- `Koch, Herman - Het Diner (2010) - libgen.li.epub` — Dutch novel
- `input_no_titles.txt` — Plain text test file

## Environment Variables

### Webapp (`webapp/.env.local`)
- `GROQ_API_KEY` - Groq API key for translation and alignment (server-side only, used by Vercel functions)
- `NEXT_PUBLIC_SUPABASE_URL` - Supabase project URL
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` - Supabase anonymous key
- `SUPABASE_SERVICE_ROLE_KEY` - Supabase service role key (server-side only)
- `DATABASE_URL` - PostgreSQL connection string
- `UPSTASH_REDIS_REST_URL` - Upstash Redis URL
- `UPSTASH_REDIS_REST_TOKEN` - Upstash Redis token
- `LEMON_SQUEEZY_WEBHOOK_SECRET` - Lemon Squeezy webhook signing secret
- `NEXT_PUBLIC_POSTHOG_KEY` - PostHog project API key
- `NEXT_PUBLIC_POSTHOG_HOST` - PostHog host URL
- `NEXT_PUBLIC_SENTRY_DSN` - Sentry DSN for error monitoring

## API Routes (Vercel Functions)

All translation and alignment endpoints run as serverless functions in the webapp (`webapp/src/app/api/`).

### POST /api/translate

Translate text using Groq LLM (includes sentence splitting). Auth required, rate-limited, quota-checked.

```json
// Request
{
  "text": "Ik eet brood. Het is lekker.",
  "source_lang": "nl",
  "target_lang": "en"
}

// Response
{
  "sentences": [
    {
      "original": "Ik eet brood.",
      "t4t": "I eat bread.",                      // translation (legacy field name)
      "src_tokens": ["Ik", "eet", "brood"],        // source tokens
      "t4t_tokens": ["I", "eat", "bread"],          // translation tokens
      "t4t_alignments": null                        // null (alignment is a separate step)
    }
  ],
  "timing": { "llm_ms": 1200, "alignment_ms": 0, "sentence_split_ms": 0, "total_ms": 1200 }
}
```

### POST /api/align-sentences

Add LLM-based word alignments to already-translated sentences. Uses Groq gpt-oss-120b with retry + exponential backoff on rate limits. Also runs expression/idiom detection.

### POST /api/define

Generate word or expression definitions via LLM. Accepts a word, its sentence context, and alignment info. Returns structured definition with examples, synonyms, and usage. Results are cached in Redis by lemma.

### POST /api/detect-content-start

LLM-based front-matter detection — analyzes first paragraphs and TOC to find where main content begins. Falls back to deterministic TOC matching when possible.

## Key Features

- **View Modes**: Side-by-side, interlinear, overlay, and original-only views
- **Interlinear Mode**: Translations inline beneath source text, with smart line-aware layout
- **Batch Translation**: Translate ahead — 5, 10, 25, 50, or custom page ranges at once
- **EPUB Import**: Full EPUB support with metadata, TOC, covers, and duplicate detection
- **Pagination**: Page-by-page display with keyboard navigation (arrow keys, home/end)
- **Translation Overlay**: Press W or hold Shift to show translations above source words
- **Self-Testing Cover**: Hide translations to test comprehension, reveal on hover
- **Graded Alignment**: Two-level highlighting — purple for confident LLM alignments, yellow for uncertain
- **Library Search**: Filter books by title, author, or language
- **Zoom Transitions**: Smooth library-to-reader transition with zoom from clicked book card
- **Font Settings**: Adjustable font size, line height, font family (serif, sans-serif, monospace)
- **Theme Support**: Light, dark, and system-following themes
- **TOC Sidebar**: Navigable table of contents with active section highlighting
- **Front-Matter Detection**: LLM-based detection of where main content begins, with skip-to-content banner
- **Caching**: IndexedDB for persistence, LRU cache (500 items) for performance
- **Authentication**: Email/password sign up/login via Supabase
- **Subscriptions**: Free tier (50 pages/month) and Pro tier (unlimited) via Lemon Squeezy
- **Rate Limiting**: Per-user and per-IP rate limits via Upstash Redis
- **Cloud Sync**: Book metadata and reading progress synced to PostgreSQL
- **Word Definitions**: Click any word for LLM-generated definitions with examples and synonyms, cached in Redis
- **Expression/Idiom Detection**: Two-pass LLM pipeline detects and highlights idiomatic expressions during alignment
- **Beta Analytics**: Session duration, pages read, translation visibility, view mode usage, batch sizes, LLM cost tracking
- **Password Reset**: Full password reset flow via Supabase Auth
- **TPM Pacing**: Batch translation paces requests to stay within Groq rate limits

## Deployment

**Vercel** hosts the webapp and serverless functions. Translation, alignment, and content detection run as Vercel functions (Next.js API routes) — no separate server needed.

The old RunPod/FastAPI server code is kept in `server/` for potential future reuse but is not deployed.

Cloud infrastructure:
- **Vercel** — Webapp hosting and serverless functions (translation, alignment, content detection)
- **Supabase** — Auth, PostgreSQL database, file storage (book covers)
- **Upstash Redis** — Rate limiting and quota tracking
- **Lemon Squeezy** — Payment processing and subscription management
- **PostHog** — Privacy-friendly analytics
- **Sentry** — Error monitoring

## Language Support

- Dutch → English
- Italian → English
- French → English
- German → English
- Spanish → English

## Coding Conventions

- **Red/Green TDD for new features**: Write a failing test first (Red), then write the minimum code to make it pass (Green), then refactor. Always run existing tests before writing new code to understand what's already covered. This avoids overgenerating code — only write what's needed to pass tests.

## Git Conventions

- Do NOT add `Co-Authored-By` lines to commit messages
- Do NOT add "Generated with Claude Code" lines to pull request descriptions
- Always commit and push after completing a new feature

## Git Worktrees

Worktree directory: `.worktrees/` (project-local, hidden). Already in `.gitignore`.

## Troubleshooting

**Translations not working**
- Check `GROQ_API_KEY` in `webapp/.env.local`
- Check browser console and network tab for errors
- Verify you're authenticated (redirects to login if not)

**Alignments missing or wrong**
- Alignment uses LLM (Groq gpt-oss-120b), check for 429 rate limit errors in network tab
- Automatic retry with exponential backoff handles transient failures

**Webapp not loading**
- Ensure `npm run dev` is running in webapp/
- No separate server needed — translations run as Vercel functions locally
