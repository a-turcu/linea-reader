# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Interlinear Reader is a Chrome extension for language learning that provides word-by-word translations while preserving the original word order. Currently supports Dutch and Italian to English translation.

The extension uses a hybrid approach:
- **Azure Translator API**: For thought-for-thought translation
- **Groq LLM API**: For word-for-word translation
- **SimAlign**: For word alignment on both translations (local Python server)

## Architecture

```
reader/
├── extension/              # Chrome Extension (Manifest V3)
│   ├── manifest.json
│   ├── background/         # Service worker for API routing
│   ├── content/           # Content script + CSS
│   ├── services/          # Translation service
│   ├── utils/             # Tokenizer, simalign client
│   ├── prompts/           # LLM prompts
│   ├── popup/             # Extension popup UI
│   └── icons/             # Extension icons
├── simalign/              # SimAlign Python library (local)
│   └── simalign/          # Core alignment algorithm
├── simalign-server/       # FastAPI server for simalign
│   ├── server.py
│   └── pyproject.toml
└── brainstorm/            # Planning & documentation
```

## How It Works

1. User clicks a sentence on any webpage
2. Extension sends text to Azure + Groq APIs in parallel:
   - Azure returns thought-for-thought translation
   - Groq returns word-for-word translation (using `wordOnlyTranslationPrompt.js`)
3. Both translations sent to local SimAlign server for word alignment
4. Alignments rendered with hover highlighting (connected source ↔ target words)

## Development

### Chrome Extension

```bash
# Load unpacked extension from extension/ folder
# 1. Go to chrome://extensions/
# 2. Enable Developer mode
# 3. Click "Load unpacked" → select extension/ folder
# 4. After changes: click refresh icon on extension card
```

### SimAlign Server

```bash
cd simalign-server

# Create environment and install dependencies
uv sync

# Start server (runs on http://localhost:8000)
uv run python server.py
```

The server must be running for word alignments to work. Without it, translations will still appear but without hover highlighting.

## Key Files

### Extension

| File | Purpose |
|------|---------|
| `manifest.json` | Extension config, permissions, content script loading |
| `background/background.js` | Routes simalign API calls (avoids mixed content) |
| `content/content-simalign.js` | Main content script: sentence detection, rendering |
| `content/content-simalign.css` | Styling for translations and highlighting |
| `services/simalignTranslationService.js` | Orchestrates Azure + Groq + SimAlign calls |
| `utils/simalignClient.js` | Client for simalign server + alignment conversion |
| `utils/tokenizer.js` | Unicode-aware word tokenization |
| `prompts/wordOnlyTranslationPrompt.js` | Groq prompt for word-for-word translation |
| `popup/popup.js` | Toggle, language selection, clear button |

### SimAlign

| File | Purpose |
|------|---------|
| `simalign-server/server.py` | FastAPI server exposing `/align` endpoint |
| `simalign/simalign/simalign.py` | Core alignment algorithm (LaBSE model) |

## API Keys

API keys are stored server-side in `simalign-server/.env` (gitignored). The extension makes no direct API calls - all requests are proxied through the local server.

```bash
cd simalign-server

# Copy the example config
cp .env.example .env

# Edit .env with your API keys
```

Required keys in `.env`:
- `GROQ_API_KEY` - Groq API key
- `AZURE_API_KEY` - Azure Translator API key
- `AZURE_REGION` - Azure region (default: westeurope)

## SimAlign Server API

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

1. Start simalign server: `cd simalign-server && uv run python server.py`
2. Load extension in Chrome
3. Navigate to Dutch/Italian webpage
4. Click any sentence
5. Verify:
   - Three lines appear: original, thought translation, word translation
   - Hover over words to see alignment highlighting
   - Check browser console for errors

## Troubleshooting

**Alignments not working**
- Verify simalign server is running on port 8000
- Check browser console for "SimAlign API call failed" errors
- Test server: `curl http://localhost:8000/health`

**Translation failed**
- Check API keys in `simalignTranslationService.js`
- Verify network access to api.groq.com and api.cognitive.microsofttranslator.com

**Extension not active**
- Click extension icon → toggle to activate
- Refresh the webpage after enabling
