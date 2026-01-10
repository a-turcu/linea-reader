# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Interlinear Reader is a Chrome extension for language learning that provides word-by-word translations while preserving the original word order. Currently supports Dutch and Italian to English translation.

The extension uses:
- **Azure Translator API**: For sentence translation
- **SimAlign**: For word alignment (local Python server)

## Architecture

```
reader/
├── extension/              # Chrome Extension (Manifest V3)
│   ├── manifest.json
│   ├── background/         # Service worker for API routing
│   ├── content/           # Content script + CSS
│   ├── services/          # Translation service
│   ├── utils/             # Tokenizer, alignment client
│   ├── prompts/           # LLM prompts
│   ├── popup/             # Extension popup UI
│   └── icons/             # Extension icons
├── webapp/                # Next.js Web Application (our main webapp)
│   ├── src/
│   │   ├── app/           # Next.js app router pages
│   │   │   ├── reader/    # Reader components
│   │   │   └── library/   # Book library
│   │   ├── services/      # Translation service client
│   │   ├── store/         # Zustand stores
│   │   ├── lib/           # Utilities, IndexedDB
│   │   └── types/         # TypeScript types
│   └── package.json
├── server/                # FastAPI backend (alignment, translation proxy)
│   ├── server.py
│   ├── pyproject.toml
│   └── .env               # API keys (gitignored)
├── simalign/              # SimAlign Python library (local)
│   └── simalign/          # Core alignment algorithm
├── readest/               # REFERENCE ONLY - external ebook reader (NOT our code)
└── brainstorm/            # Planning & documentation
```

**IMPORTANT**: The `readest/` directory is an external reference codebase, NOT our webapp. Our webapp code lives in `webapp/`. Do not modify files in `readest/`.

## Terminology

The app uses two translation types:

| Term | Aliases | Source | Description |
|------|---------|--------|-------------|
| **Thought-for-thought (T4T)** | t4t, thought translation, azure translation | Azure Translator API | Natural, fluent sentence translation |
| **Word-for-word (W4W)** | w4w, word translation, groq translation | Groq LLM | Literal word-by-word translation preserving word order |

## How It Works

1. User clicks a sentence on any webpage
2. Extension sends text to Azure Translator API for T4T (thought-for-thought) translation
3. Extension sends text to Groq for W4W (word-for-word) translation
4. Both translations sent to local SimAlign server for word alignment
5. Sentence replaced with subtitle-style display:
   - Original words shown with purple underlines
   - Translations appear as subtitles below each word/group
   - Consecutive aligned words are grouped under a single underline
   - Click translated sentence to restore original

## Development

### Webapp

```bash
cd webapp

# Install dependencies
npm install

# Start development server (runs on http://localhost:3000)
npm run dev
```

The webapp auto-translates documents on open using the batch translation pipeline:
1. Collects all paragraphs (max 2600 words)
2. Single API call to server
3. Server: spaCy sentence split → Azure + Groq parallel translation
4. Results cached in IndexedDB

### Chrome Extension

```bash
# Load unpacked extension from extension/ folder
# 1. Go to chrome://extensions/
# 2. Enable Developer mode
# 3. Click "Load unpacked" → select extension/ folder
# 4. After changes: click refresh icon on extension card
```

### Server

```bash
cd server

# Create environment and install dependencies
uv sync

# Start server (runs on http://localhost:8000)
uv run python server.py
```

The server must be running for translations and alignments to work.

## Key Files

### Webapp (webapp/)

| File | Purpose |
|------|---------|
| `src/app/reader/components/Reader.tsx` | Main reader component, auto-translates on document load |
| `src/app/reader/components/ColumnView.tsx` | Displays paragraphs with translations |
| `src/app/reader/components/ParagraphRenderer.tsx` | Renders individual paragraphs |
| `src/app/reader/components/AlignedSentence.tsx` | Renders aligned word translations |
| `src/services/translationService.ts` | API client for server (translatePage, translateParagraph) |
| `src/lib/db.ts` | IndexedDB storage for books and translations |
| `src/lib/alignmentUtils.ts` | Alignment data conversion utilities |
| `src/types/translation.ts` | Translation types (SentenceTranslation, AlignmentGroup) |
| `src/types/book.ts` | Book and paragraph types |
| `src/store/readerStore.ts` | Zustand store for reader state |

### Extension (extension/)

| File | Purpose |
|------|---------|
| `manifest.json` | Extension config, permissions, content script loading |
| `background/background.js` | Routes API calls to server (avoids mixed content) |
| `content/content-simalign.js` | Main content script: sentence detection, rendering |
| `content/content-simalign.css` | Styling for translations and highlighting |
| `services/simalignTranslationService.js` | Orchestrates Azure + Groq + SimAlign calls |
| `utils/simalignClient.js` | Client for simalign server + alignment conversion |
| `utils/tokenizer.js` | Unicode-aware word tokenization |
| `prompts/wordOnlyTranslationPrompt.js` | Groq prompt for word-for-word translation |
| `popup/popup.js` | Toggle, language selection, clear button |

### Server (server/)

| File | Purpose |
|------|---------|
| `server/server.py` | FastAPI server for alignment and translation proxy |
| `simalign/simalign/simalign.py` | Core alignment algorithm (LaBSE model) |

## API Keys

API keys are stored server-side in `server/.env` (gitignored). The extension makes no direct API calls - all requests are proxied through the local server.

```bash
cd server

# Copy the example config
cp .env.example .env

# Edit .env with your API keys
```

Required keys in `.env`:
- `GROQ_API_KEY` - Groq API key
- `AZURE_API_KEY` - Azure Translator API key
- `AZURE_REGION` - Azure region (default: westeurope)

## Server API

### POST /translate-paragraph (used by webapp)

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
      "azure": "I eat bread.",
      "groq": "I eat bread.",
      "src_tokens": ["Ik", "eet", "brood"],
      "azure_tokens": ["I", "eat", "bread"],
      "groq_tokens": ["I", "eat", "bread"],
      "azure_alignments": { "fwd": [...], "rev": [...] },
      "groq_alignments": { "fwd": [...], "rev": [...] }
    }
  ]
}
```

Pipeline: spaCy sentence split → " | " join → Azure + Groq parallel → split → SimAlign

### POST /align

```json
// Request
{
  "src_words": ["Ik", "eet", "brood"],
  "trg_words": ["I", "eat", "bread"]
}

// Response
{
  "fwd": [[0, 0], [1, 1], [2, 2]],  // Forward alignments
  "rev": [[0, 0], [1, 1], [2, 2]],  // Reverse alignments (primary)
  "sim_matrix": [[...]]             // Similarity scores
}
```

The extension uses "fr" method: reverse as primary, forward with 0.85 threshold as fallback.

## Language Support

- Dutch → English (primary)
- Italian → English
- Infrastructure for: German, French, Spanish

Language selection in extension popup, stored via `chrome.storage.sync`.

## Testing

1. Start server: `cd server && uv run python server.py`
2. Load extension in Chrome
3. Navigate to Dutch/Italian webpage
4. Click any sentence
5. Verify:
   - Three lines appear: original, thought translation, word translation
   - Hover over words to see alignment highlighting
   - Check browser console for errors

## Troubleshooting

**Alignments not working**
- Verify server is running on port 8000
- Check browser console for API errors
- Test server: `curl http://localhost:8000/health`

**Translation failed**
- Check API keys in `server/.env`
- Verify server is running and keys are configured

**Extension not active**
- Click extension icon → toggle to activate
- Refresh the webpage after enabling
