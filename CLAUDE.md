# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Interlinear Reader is a language learning application that provides word-by-word translations while preserving the original word order. It exists as both a **Next.js webapp** (primary) and a **Chrome extension**. Currently supports Dutch and Italian to English translation.

The application uses:
- **Groq LLM (Llama 3.3-70B)**: Single "triplet translation" call produces both T4T and W4W translations
- **Azure Translator API**: Fallback for T4T if Groq fails
- **SimAlign (LaBSE model)**: Word alignment between source and translated text

## Architecture

```
reader/
├── webapp/                # Next.js Web Application (PRIMARY - our main app)
│   ├── src/
│   │   ├── app/           # Next.js app router pages
│   │   │   ├── reader/    # Reader page and components
│   │   │   │   ├── page.tsx
│   │   │   │   └── components/
│   │   │   └── library/   # Book library page
│   │   ├── services/      # Translation service client
│   │   ├── store/         # Zustand stores (reader, settings, hover, library)
│   │   ├── lib/           # Utilities (IndexedDB, alignment, pagination)
│   │   └── types/         # TypeScript types
│   └── package.json
├── server/                # FastAPI backend (translation + alignment)
│   ├── server.py          # Main server with triplet translation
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
├── readest/               # REFERENCE ONLY - external ebook reader (NOT our code)
└── brainstorm/            # Planning & documentation
```

**IMPORTANT**: The `readest/` directory is an external reference codebase, NOT our webapp. Our webapp code lives in `webapp/`. Do not modify files in `readest/`.

## Terminology

The app uses two translation types, both produced by a single Groq LLM call:

| Term | Aliases | Description |
|------|---------|-------------|
| **Thought-for-thought (T4T)** | t4t, thought translation, `azure` field | Natural, fluent sentence translation |
| **Word-for-word (W4W)** | w4w, word translation, `groq` field | Literal word-by-word translation preserving word order |

Note: The field names `azure` and `groq` are legacy - both now come from the same Groq triplet translation call.

## Translation Pipeline

The server uses **triplet translation**: a single Groq LLM call (Llama 3.3-70B) that produces both T4T and W4W translations together. The prompt asks the model to output a numbered format:

```
1.
T: [natural translation]
W: [word-for-word translation]

2.
T: ...
W: ...
```

**Pipeline steps:**
1. Text truncated to max ~2600 words
2. spaCy splits text into sentences (language-specific models)
3. Sentences joined with " | " delimiter
4. Single Groq API call produces both translations
5. Response parsed and validated (punctuation repair)
6. SimAlign generates word alignments for both T4T and W4W
7. Results returned with tokens and alignment data

**Fallback**: If Groq fails, Azure Translator provides T4T only (no W4W).

## Webapp Structure (webapp/src/)

### Reader Components (app/reader/components/)

| File | Purpose |
|------|---------|
| `Reader.tsx` | Main reader component - pagination, translation management, keyboard nav |
| `PageView.tsx` | Two-column layout: original text (left) | translations (right) |
| `AlignedSentence.tsx` | Renders word-level alignments with hover interactions |
| `WordOverlay.tsx` | Shows literal W4W translations above/below words |
| `TranslationCover.tsx` | Self-testing feature - hides translations to test comprehension |
| `PageNavigation.tsx` | Bottom navigation bar with page controls |
| `ReaderHeader.tsx` | Top header with retranslate button |
| `SentenceGridView.tsx` | Alternative grid layout for sentences |
| `FontSettingsPanel.tsx` | Font size, line height, font family controls |

### Services (services/)

| File | Purpose |
|------|---------|
| `translationService.ts` | API client: `translatePage()`, `translateParagraph()`, `splitSentences()` |

### State Management (store/)

| File | Purpose |
|------|---------|
| `readerStore.ts` | Reader state with LRU cache (500 items max) for translations |
| `settingsStore.ts` | Font size, line height, font family settings |
| `hoverStore.ts` | Hover state for alignment highlighting |
| `libraryStore.ts` | Book library state |

### Utilities (lib/)

| File | Purpose |
|------|---------|
| `db.ts` | IndexedDB storage using Dexie (books, content, translations) |
| `alignmentUtils.ts` | Converts SimAlign output to visual alignment groups (Union-Find) |
| `pagination.ts` | Page boundary calculations |
| `columnSync.ts` | Settings for word overlay overlap handling |
| `wordOverlay.ts` | Vertical offset and sizing for literal translations |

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

The webapp auto-translates documents on open:
1. Collects paragraphs for current page (pagination-based)
2. Batch API call to server (`/translate-paragraph`)
3. Server: spaCy split → Groq triplet translation → SimAlign
4. Results cached in IndexedDB and in-memory LRU cache

### Server

```bash
cd server

# Create environment and install dependencies
uv sync

# Start server (runs on http://localhost:8000)
uv run python server.py
```

The server must be running for translations and alignments to work.

### Chrome Extension

```bash
# Load unpacked extension from extension/ folder
# 1. Go to chrome://extensions/
# 2. Enable Developer mode
# 3. Click "Load unpacked" → select extension/ folder
# 4. After changes: click refresh icon on extension card
```

## API Keys

API keys are stored server-side in `server/.env` (gitignored).

```bash
cd server
cp .env.example .env
# Edit .env with your API keys
```

Required keys in `.env`:
- `GROQ_API_KEY` - Groq API key (primary)
- `AZURE_API_KEY` - Azure Translator API key (fallback)
- `AZURE_REGION` - Azure region (default: westeurope)

## Server API

### POST /translate-paragraph (main endpoint)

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
      "azure": "I eat bread.",        // T4T (thought-for-thought)
      "groq": "I eat bread.",         // W4W (word-for-word)
      "src_tokens": ["Ik", "eet", "brood"],
      "azure_tokens": ["I", "eat", "bread"],
      "groq_tokens": ["I", "eat", "bread"],
      "azure_alignments": { "fwd": [...], "rev": [...] },
      "groq_alignments": { "fwd": [...], "rev": [...] }
    }
  ],
  "timing": { "llm_ms": 1200, "align_ms": 50, "split_ms": 10 }
}
```

### POST /translate-paragraph-fast

Azure-only fast path (T4T only, no W4W). Used for progressive loading.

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

### POST /split-sentences

```json
// Request
{ "text": "Ik eet brood. Het is lekker.", "lang": "nl" }

// Response
{ "sentences": ["Ik eet brood.", "Het is lekker."] }
```

### GET /health

Returns server status and configuration info.

## Key Features

- **Pagination**: Documents displayed page-by-page with keyboard navigation (arrow keys, home/end)
- **Word Overlay**: Press W or hold Shift to show literal translations above words
- **Self-Testing Cover**: Hide translations to test comprehension, reveal on hover
- **Alignment Highlighting**: Hover over words to see source-target alignment
- **Font Settings**: Adjustable font size, line height, font family
- **Caching**: IndexedDB for persistence, LRU cache (500 items) for performance

## Language Support

- Dutch → English (primary)
- Italian → English
- Infrastructure for: German, French, Spanish

## Troubleshooting

**Translations not working**
- Verify server is running: `curl http://localhost:8000/health`
- Check API keys in `server/.env`
- Check browser console for errors

**Alignments look wrong**
- Verify server has CUDA/GPU support for better SimAlign performance
- Check that both T4T and W4W translations were generated (not fallback mode)

**Webapp not loading**
- Ensure `npm run dev` is running in webapp/
- Check that server is running on port 8000
