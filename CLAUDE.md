# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Interlinear Reader is a Dutch-to-English language learning tool that provides word-by-word translations while preserving the original word order. The project has two main components:

1. **Web Application** (`server/`, `public/`): A standalone web app for testing and debugging interlinear translations
2. **Chrome Extension** (`extension/`): A browser extension that enables on-page interlinear translations on any webpage

## Core Architecture

### Translation Pipeline

The system uses Groq's GPT-OSS 120B model with a two-step translation approach:

1. **Natural Translation**: First translates the full sentence naturally for best quality
2. **Intelligent Alignment** (`server/services/twoStepTranslationService.js`): Then aligns and groups words by semantic meaning
3. **Response Format**: Returns a full translation plus grouped word alignments with `+` separators for multi-word phrases
4. **Order Preservation**: Maintains original word order (critical for interlinear reading)

### Key Design Pattern: Two-Step Translation with Grouping

The service uses `prompts/two_step_no_examples.txt` which instructs the LLM to:
1. Translate the full sentence naturally
2. Align source and target words/phrases, grouping semantically related words together

Response format:
```json
{
  "full_translation": "complete natural translation",
  "alignments": {
    "source_word": "target_word",
    "multi+word+phrase": "corresponding+translation",
    ...
  }
}
```

This eliminates the need for pre-tokenization and allows the LLM to make intelligent decisions about word grouping (e.g., "als een" → "like a" as a single semantic unit).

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
node test-two-step.js "Ik wil een boterham eten."
```

This bypasses the web UI and directly calls the translation service, displaying grouped word alignments in the terminal.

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

**Note**: The Chrome extension has a hardcoded API key in `extension/services/translationService.js:12` (for development only, not secure for production).

## File Structure

### Server (Node.js + Express)
- `server/index.js`: Express server with `/api/translate` endpoint
- `server/services/twoStepTranslationService.js`: Core two-step translation logic using Groq API

### Frontend (Vanilla JavaScript)
- `public/index.html`: Web UI for translation testing
- `public/app.js`: Frontend logic for calling API and rendering interlinear display
- `public/styles.css`: Styling for interlinear word pairs

### Chrome Extension
- `extension/manifest.json`: Chrome Extension v3 manifest
- `extension/content/content.js`: Content script injected into webpages
- `extension/services/translationService.js`: Groq API integration (adapted from server version for browser use)
- `extension/utils/sentenceDetector.js`: Utility to detect sentence boundaries
- `extension/utils/tokenizer.js`: Word tokenization utility (used for display purposes)
- `extension/prompts/`: Prompt templates loaded via content scripts
- `extension/popup/`: Extension popup UI for settings/controls

### Prompts
- `prompts/two_step_no_examples.txt`: **Primary prompt** used by the server translation service
- `prompts/two_step_translation_alignment_semantic_unit.txt`: Alternative two-step prompt variant
- `extension/prompts/twoStepTranslationPrompt.js`: Prompt template used by the Chrome extension

## Important Implementation Details

### Two-Step Translation Approach

The translation service uses a two-step approach:
1. **Step 1 - Natural Translation**: Produces a high-quality, natural translation of the full sentence
2. **Step 2 - Semantic Alignment**: Intelligently aligns and groups source/target words by semantic meaning

This approach allows the LLM to:
- Make context-aware translation decisions
- Group multi-word expressions (e.g., "als een" → "like a")
- Maintain semantic coherence while preserving word order

### Grouped Alignments with `+` Separator

Words that form semantic units are joined with `+` symbols:
- Single words: `"hond": "dog"`
- Multi-word phrases: `"als+een": "like+a"`
- The server converts these back to spaces in the API response for display

### Error Handling

- `twoStepTranslationService.js`: Validates response structure and alignment format
- `twoStepTranslationService.js`: Catches JSON parsing errors from malformed LLM responses
- `server/index.js`: Validates GROQ_API_KEY before processing requests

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
  "translated": "full natural translation",
  "aligned": [
    { "original": "word1", "translation": "translation1", "wordCount": 1 },
    { "original": "multi word phrase", "translation": "corresponding translation", "wordCount": 3 }
  ]
}
```

Note: The `aligned` array contains grouped semantic units. The `wordCount` field indicates how many source words are in each group. The `+` separators from the LLM response are converted back to spaces for display.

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
- Uses same two-step translation approach as server version
- Has its own prompt template in `extension/prompts/twoStepTranslationPrompt.js`

## Testing Strategy

When testing translations, use examples that demonstrate:
- Simple subject-verb-object sentences: "Ik eet brood"
- Compound verbs: "Ik kom morgen terug"
- Multi-word expressions: "Ik heb geen idee"
- Idioms that shouldn't be translated literally

The `test-two-step.js` script is the fastest way to verify translation quality without UI overhead.
