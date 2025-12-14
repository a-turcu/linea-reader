# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Interlinear Reader is a Dutch-to-English language learning tool that provides word-by-word translations while preserving the original word order. The project has two main components:

1. **Web Application** (`server/`, `public/`): A standalone web app for testing and debugging interlinear translations
2. **Chrome Extension** (`extension/`): A browser extension that enables on-page interlinear translations on any webpage

## Core Architecture

### Translation Pipeline

The system uses Groq's Llama 3.1 8B Instant model to create word-aligned translations:

1. **Tokenization** (`server/utils/tokenizer.js`): Splits text into individual words, removing punctuation
2. **LLM Translation** (`server/services/groqTranslationService.js`): Sends tokenized words to Groq API with a structured prompt
3. **Response Format**: Returns a JSON dictionary mapping each source word to its translation
4. **Order Preservation**: The translation service maintains original word order (critical for interlinear reading)

### Key Design Pattern: Dictionary-Based Alignment

The service uses `prompts/token_translation_aligned.txt` which instructs the LLM to return:
```json
{
  "sourceWord1": "translation1",
  "sourceWord2": "translation2 phrase",
  ...
}
```

The service then iterates through the original token array to reconstruct aligned arrays in `groqTranslationService.js:81-91`, ensuring the correct order is preserved even if the LLM returns keys in a different order.

## Development Commands

### Web Application

```bash
# Install dependencies
npm install

# Start development server with auto-reload
npm run dev

# Start production server
npm start
```

The server runs on `http://localhost:3000` (configurable via `PORT` environment variable).

### Testing Translation Service

```bash
# CLI test script for quick translation testing
node test-translate.js "Ik wil een boterham eten."
```

This bypasses the web UI and directly calls the translation service, displaying word-by-word alignment in the terminal.

### Chrome Extension

1. Load unpacked extension from `extension/` folder in Chrome (`chrome://extensions/`)
2. Make changes to extension files
3. Click refresh icon on extension card in `chrome://extensions/`
4. Reload any test webpage to see changes

## Environment Variables

Required in `.env` file:

```
GROQ_API_KEY=your_groq_api_key_here
PORT=3000  # optional, defaults to 3000
```

**Note**: The Chrome extension has a hardcoded API key in `extension/services/translationService.js:7` (for development only, not secure for production).

## File Structure

### Server (Node.js + Express)
- `server/index.js`: Express server with `/api/translate` endpoint
- `server/services/groqTranslationService.js`: Core translation logic using Groq SDK
- `server/utils/tokenizer.js`: Word tokenization utility

### Frontend (Vanilla JavaScript)
- `public/index.html`: Web UI for translation testing
- `public/app.js`: Frontend logic for calling API and rendering interlinear display
- `public/styles.css`: Styling for interlinear word pairs

### Chrome Extension
- `extension/manifest.json`: Chrome Extension v3 manifest
- `extension/content/content.js`: Content script injected into webpages
- `extension/services/translationService.js`: Groq API integration (similar to server version)
- `extension/popup/`: Extension popup UI for settings/controls

### Prompts
- `prompts/token_translation_aligned.txt`: **Primary prompt** used by the translation service
- Other prompt files in `prompts/`: Experimental/archived prompt variations

## Important Implementation Details

### Tokenization Strategy

The tokenizer (`server/utils/tokenizer.js`) uses the regex `/\b[\w']+\b/g` to:
- Preserve apostrophes within words (e.g., "don't")
- Remove all other punctuation
- Split on whitespace

This ensures clean word-by-word alignment without punctuation interference.

### Order Preservation

The translation service (`groqTranslationService.js:76-91`) explicitly iterates through the original token array rather than relying on Object.keys() to ensure the output maintains the source language word order. This is critical for interlinear reading comprehension.

### Error Handling

- `groqTranslationService.js:86-90`: Falls back to original token if translation is missing
- `groqTranslationService.js:100-102`: Catches JSON parsing errors from malformed LLM responses
- `server/index.js:31-35`: Validates GROQ_API_KEY before processing requests

## API Endpoints

### POST /api/translate

**Request:**
```json
{
  "text": "Dutch text to translate"
}
```

**Response:**
```json
{
  "original": "original text",
  "translated": "full translation",
  "aligned": [
    { "original": "word1", "translation": "translation1" },
    { "original": "word2", "translation": "translation2" }
  ]
}
```

### GET /api/health

Health check endpoint returning `{ status: 'ok', timestamp: ... }`.

## Language Learning Context

This tool is designed for **interlinear reading**, a language learning technique where:
- Original text order is preserved (not reordered to match target language grammar)
- Each source word shows its meaning directly below
- Learners gradually build vocabulary while maintaining grammatical awareness of the source language

**Do not** reorder words to create grammatically correct English sentences. The goal is to help learners understand Dutch word-by-word structure.

## Chrome Extension Architecture

The extension has a different architecture than the web app:
- No backend server - calls Groq API directly from content script
- Content script (`extension/content/content.js`) adds click handlers to page elements
- Translations are injected into the DOM below clicked sentences
- Uses same tokenization and prompt logic as server version

## Testing Strategy

When testing translations, use examples that demonstrate:
- Simple subject-verb-object sentences: "Ik eet brood"
- Compound verbs: "Ik kom morgen terug"
- Multi-word expressions: "Ik heb geen idee"
- Idioms that shouldn't be translated literally

The `test-translate.js` script is the fastest way to verify translation quality without UI overhead.
