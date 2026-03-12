# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Mission

Interlinear Reader helps language learners assimilate vocabulary through extensive reading. Think of it as **subtitles for reading** — translations and word alignments let users start reading real texts earlier in their learning journey, building vocabulary naturally through context.

**Our goals:**
- Get learners reading real texts faster and more confidently after starting a new language
- Provide translations and word-level alignments that support comprehension without interrupting flow
- Deliver a smooth, polished reading experience above all else

**Smooth user experience is paramount.** Every feature, interaction, and design decision should serve the reader. If something feels clunky, slow, or distracting, it's a bug. Claude should prioritize UX quality in all development work — fast interactions, clean transitions, minimal friction, and a UI that stays out of the reader's way.

## Project Overview

Interlinear Reader exists as both a **Next.js webapp** (primary) and a **Chrome extension** (secondary). Currently supports Dutch and Italian to English translation.

The application uses:
- **Groq LLM (Llama 3.3-70B)**: Produces sentence translations
- **SimAlign (LaBSE model)**: Word alignment between source and translated text
- **Supabase**: Authentication, PostgreSQL database, and file storage
- **Lemon Squeezy**: Subscription/payment processing
- **Upstash Redis**: Rate limiting and monthly quota tracking
- **PostHog**: Privacy-friendly analytics
- **Sentry**: Error monitoring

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
│   │   │   └── api/       # API proxy route + webhook handlers
│   │   ├── components/    # Shared components
│   │   ├── services/      # Translation service client
│   │   ├── store/         # Zustand stores (reader, settings, hover, library)
│   │   ├── lib/           # Utilities, database, cloud integrations
│   │   │   ├── db/        # Drizzle ORM schema + server actions
│   │   │   └── supabase/  # Supabase client + storage utilities
│   │   └── types/         # TypeScript types
│   └── package.json
├── server/                # FastAPI backend (translation + alignment)
│   ├── server.py          # Main server with translation + alignment
│   ├── Dockerfile         # Docker containerization for deployment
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
├── simalign/              # SimAlign Python library (local)
│   └── simalign/          # Core alignment algorithm
├── experiments/            # Research & benchmarks
│   ├── simalign/          # SimAlign alignment experiments (Python)
│   └── llm-alignment/     # LLM alignment experiments (TypeScript)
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

The server uses Groq LLM (Llama 3.3-70B) for translations. The prompt asks the model to output a numbered format:

```
1. [translation]
2. [translation]
```

**Pipeline steps:**
1. Text truncated to max ~2600 words
2. spaCy splits text into sentences (language-specific models)
3. Sentences formatted as numbered list
4. Single Groq API call produces translations
5. Response parsed and validated (punctuation repair)
6. SimAlign generates word alignments (with graded confidence scores)
7. Results returned with tokens and alignment data

**Two-phase translation**: Translation and alignment can run as separate steps — fast LLM translation first (`skip_alignment=true`), then alignment added later via `/align-sentences`. This gives users faster initial results.

**Smart Translation Skipping**: When translating a range of pages, the system skips:
- Pages that are already fully translated ('complete' state)
- Individual paragraphs that already have translations

This prevents redundant API calls when re-translating partially completed content.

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
| `translationService.ts` | API client: `translatePage()`, `translateParagraph()`, `splitSentences()` |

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
| `alignmentUtils.ts` | Converts SimAlign output to visual alignment groups (Union-Find), graded confidence |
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

### Server

```bash
cd server

# Create environment and install dependencies
uv sync

# Start server (runs on http://localhost:8000)
uv run python server.py
```

Or from the root: `./start-server.sh`

The server must be running for translations and alignments to work.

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

### Server (`server/.env`)
- `GROQ_API_KEY` - Groq API key for translation

### Webapp (`webapp/.env.local`)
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

## Server API

### POST /translate-paragraph (main endpoint)

```json
// Request
{
  "text": "Ik eet brood. Het is lekker.",
  "source_lang": "nl",
  "target_lang": "en",
  "skip_alignment": false
}

// Response
{
  "sentences": [
    {
      "original": "Ik eet brood.",
      "t4t": "I eat bread.",                    // translation (legacy field name)
      "src_tokens": ["Ik", "eet", "brood"],       // source tokens
      "t4t_tokens": ["I", "eat", "bread"],         // translation tokens
      "t4t_alignments": { "fwd": [...], "primary": [...], "graded": [...] }
    }
  ],
  "timing": { "llm_ms": 1200, "alignment_ms": 50, "sentence_split_ms": 10, "total_ms": 1260 }
}
```

### POST /align-sentences

Add alignments to already-translated sentences (used for two-phase translation).

### POST /align

```json
// Request
{ "src_words": ["Ik", "eet", "brood"], "trg_words": ["I", "eat", "bread"] }

// Response
{
  "fwd": [[0, 0], [1, 1], [2, 2]],
  "rev": [[0, 0], [1, 1], [2, 2]],
  "sim_matrix": [[...]]
}
```

### POST /translate/groq

Direct Groq translation without alignment (fast path).

### POST /detect-content-start

LLM-based front-matter detection — analyzes first ~50 paragraphs to find where main content begins.

### GET /health

Returns server status and configuration info.

### GET /ping

Lightweight health check endpoint.

## Key Features

- **View Modes**: Side-by-side, interlinear, overlay, and original-only views
- **Interlinear Mode**: Translations inline beneath source text, with smart line-aware layout
- **Batch Translation**: Translate ahead — 5, 10, 25, 50, or custom page ranges at once
- **EPUB Import**: Full EPUB support with metadata, TOC, covers, and duplicate detection
- **Pagination**: Page-by-page display with keyboard navigation (arrow keys, home/end)
- **Translation Overlay**: Press W or hold Shift to show translations above source words
- **Self-Testing Cover**: Hide translations to test comprehension, reveal on hover
- **Graded Alignment**: Two-level highlighting — purple for confident alignments, yellow for uncertain
- **Font Settings**: Adjustable font size, line height, font family (serif, sans-serif, monospace)
- **Theme Support**: Light, dark, and system-following themes
- **TOC Sidebar**: Navigable table of contents with active section highlighting
- **Front-Matter Detection**: LLM-based detection of where main content begins, with skip-to-content banner
- **Caching**: IndexedDB for persistence, LRU cache (500 items) for performance
- **Authentication**: Email/password sign up/login via Supabase
- **Subscriptions**: Free tier (50 pages/month) and Pro tier (unlimited) via Lemon Squeezy
- **Rate Limiting**: Per-user and per-IP rate limits via Upstash Redis
- **Cloud Sync**: Book metadata and reading progress synced to PostgreSQL

## Deployment

The server is containerized with Docker and deployed on **RunPod** (serverless GPU). The webapp uses an API proxy route (`/api/[...path]`) to route requests to the RunPod endpoint.

Cloud infrastructure:
- **Supabase** — Auth, PostgreSQL database, file storage (book covers)
- **Upstash Redis** — Rate limiting and quota tracking
- **Lemon Squeezy** — Payment processing and subscription management
- **PostHog** — Privacy-friendly analytics
- **Sentry** — Error monitoring

## Language Support

- Dutch → English (primary)
- Italian → English
- Infrastructure for: German, French, Spanish

## Git Conventions

- Do NOT add `Co-Authored-By` lines to commit messages
- Do NOT add "Generated with Claude Code" lines to pull request descriptions

## Git Worktrees

Worktree directory: `.worktrees/` (project-local, hidden). Already in `.gitignore`.

## Troubleshooting

**Translations not working**
- Verify server is running: `curl http://localhost:8000/health`
- Check `GROQ_API_KEY` in `server/.env`
- Check browser console for errors

**Alignments look wrong**
- Verify server has CUDA/GPU support for better SimAlign performance

**Webapp not loading**
- Ensure `npm run dev` is running in webapp/
- Check that server is running on port 8000
