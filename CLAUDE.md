# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Interlinear Reader is a multilingual language learning tool that provides word-by-word translations while preserving the original word order. Currently supports Dutch and Italian to English translation. The project has two main components:

1. **Web Application** (`server/`, `public/`): A standalone web app for testing and debugging interlinear translations
2. **Chrome Extension** (`extension/`): A browser extension that enables on-page interlinear translations on any webpage

The project implements **four different translation strategies**:
1. Two-step translation with semantic grouping (primary approach)
2. Dual translation (thought-for-thought + word-for-word)
3. Word-for-word literal translation
4. Azure Hybrid (Azure Translator + Groq LLM - currently active in extension)

## Core Architecture

### Translation Pipeline

The system supports multiple LLM providers and translation strategies:

**Current Active Configuration:**
- **Web Server**: Uses OpenAI API (gpt-5-nano-2025-08-07) via `openaiTranslationService.js`
- **Chrome Extension**: Uses Azure Hybrid approach via `azureTranslationService-azure.js` (Azure Translator + Groq LLM)

**Translation Approaches:**
1. **Two-Step Translation** (Primary): Natural translation → Semantic alignment
2. **Dual Translation**: Thought-for-thought + Word-for-word in one call
3. **Word-for-Word Literal**: Maintains exact word order
4. **Azure Hybrid**: Parallel API calls for optimal quality + alignment

### Key Design Patterns

#### 1. Two-Step Translation with Semantic Grouping

Uses `prompts/two_step_no_examples.txt` (server) or `prompts/two_step_system_prompt.txt`:
1. Translate the full sentence naturally
2. Align source and target words/phrases, grouping semantically related words together

Response format:
```json
{
  "full_translation": "complete natural translation",
  "alignments": {
    "source_word": "target_word",
    "multi+word+phrase": "corresponding+translation",
    "repeated_word_1": "first_instance",
    "repeated_word_2": "second_instance"
  }
}
```

**Position Markers**: Repeated words use `_1`, `_2`, `_3` suffixes to track each instance separately.

#### 2. Azure Hybrid Architecture (Active in Extension)

Parallel API calls combining:
- **Azure Translator**: High-quality thought-for-thought translation
- **Groq LLM**: Word-for-word alignment with semantic grouping
- **Graceful Degradation**: Falls back if one API fails
- **Color Coding**: 8-color palette for visual word alignment highlighting

#### 3. Alignment Parsing & Normalization

The extension uses specialized parsers (`alignmentParser-azure.js`, `alignmentParser-wordforword.js`) to:
- Convert LLM alignment objects to color-coded groups
- Normalize words to match tokenizer output
- Handle repeated words with position markers
- Process special characters (ë, ï, ö, ü, etc.)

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

### Testing Translation Services

```bash
# Test two-step translation with Groq API
node test-two-step.js "Ik wil een boterham eten."

# Test thought-for-thought translation
node test-thought.js "Ik wil een boterham eten."

# Test OpenAI translation service
node test-openai.js "Ik wil een boterham eten."
```

These bypass the web UI and directly call translation services, displaying results in the terminal.

### Chrome Extension

1. Load unpacked extension from `extension/` folder in Chrome (`chrome://extensions/`)
2. Make changes to extension files
3. Click refresh icon on extension card in `chrome://extensions/`
4. Reload any test webpage to see changes

## Environment Variables

Required in `.env` file (for web server):

```
GROQ_API_KEY=your_groq_api_key_here
OPENAI_API_KEY=your_openai_api_key_here
GOOGLE_TRANSLATE_API_KEY=your_google_api_key_here  # optional
PORT=3000  # optional, defaults to 3000
```

**Security Warning**: The Chrome extension has hardcoded API keys in multiple files (for development only):
- `extension/services/translationService.js` - Groq API key
- `extension/services/azureTranslationService-azure.js` - Azure + Groq API keys
- `extension/services/wordForWordTranslationService.js` - Groq API key

**NOT secure for production**. For production, use a backend proxy or extension-specific API management.

## File Structure

### Server (Node.js + Express)
- `server/index.js`: Express server with `/api/translate` endpoint (currently uses OpenAI service)
- `server/services/`:
  - `openaiTranslationService.js`: **Currently active** - OpenAI API (gpt-5-nano) two-step translation
  - `twoStepTranslationService.js`: Groq API (gpt-oss-120b) two-step translation
  - `dualTranslationService.js`: Groq API dual translation (thought-for-thought + word-for-word)

### Frontend (Vanilla JavaScript)
- `public/index.html`: Web UI for translation testing
- `public/app.js`: Frontend logic for calling API and rendering interlinear display
- `public/styles.css`: Styling for interlinear word pairs

### Chrome Extension

#### Core Files
- `extension/manifest.json`: Chrome Extension v3 manifest (currently loads content-azure.js)

#### Content Scripts (DOM Manipulation)
- `extension/content/content-azure.js`: **Currently active** - Azure hybrid translation with color-coded alignment
- `extension/content/content.js`: Original dual translation content script (thought-for-thought + word-for-word)
- `extension/content/content-wordforword.js`: Word-for-word only variant
- `extension/content/content-azure.css`: **Currently active** - Azure UI styling
- `extension/content/content.css`: Original dual translation styling
- `extension/content/content-wordforword.css`: Word-for-word styling

#### Translation Services
- `extension/services/azureTranslationService-azure.js`: **Currently active** - Azure + Groq hybrid service
- `extension/services/translationService.js`: Groq API dual translation
- `extension/services/wordForWordTranslationService.js`: Groq API word-for-word translation

#### Utilities
- `extension/utils/tokenizer.js`: Unicode-aware word tokenization (preserves special characters)
- `extension/utils/sentenceDetector.js`: Regex-based sentence detection
- `extension/utils/alignmentParser-azure.js`: **Currently active** - Azure alignment parser with 8-color highlighting
- `extension/utils/alignmentParser-wordforword.js`: Word-for-word alignment parser

#### Prompts
- `extension/prompts/dualTranslationPrompt.js`: Dual translation system + user prompts
- `extension/prompts/twoStepTranslationPrompt.js`: Two-step translation prompt
- `extension/prompts/wordForWordPrompt.js`: Word-for-word translation prompt
- `extension/prompts/wordForWordTranslationAlignment.js`: Word-for-word with detailed alignment

#### Popup UI
- `extension/popup/popup.html`: Extension toggle, language selection, clear button
- `extension/popup/popup.js`: State management with chrome.storage.sync
- `extension/popup/popup.css`: Modern purple-themed UI

#### Icons
- `extension/icons/icon16.png`, `icon48.png`, `icon128.png`: Extension icons

#### Documentation
- `extension/README.md`: Full extension documentation
- `extension/README-WORDFORWORD.md`: Word-for-word variant documentation

### Prompts (Server)
- `prompts/two_step_no_examples.txt`: **Primary prompt** - Two-step with semantic grouping, includes position markers for repeated words
- `prompts/two_step_system_prompt.txt`: System prompt variant with template replacements for language variables
- `prompts/semantic_unit_grouping_full.txt`: Comprehensive guide to semantic unit identification and decision framework
- `prompts/two_step_less_groups.txt`: Variant emphasizing minimal grouping ("default to separate")
- `prompts/two_step_translation_alignment_semantic_unit.txt`: Alternative two-step variant
- `prompts/dual_translation.txt`: Prompt for dual translation (thought-for-thought + word-for-word)
- `prompts/group_focus.txt`: Focused prompt on semantic grouping strategies
- `prompts/example.js`: Example prompt structure in JavaScript format

### Test Data
- `examples/hard_translation.txt`: Complex test sentence with separable verbs and idioms

### Research & Planning
- `brainstorm/interlinear.md`: App concept and architecture notes
- `brainstorm/ideas.txt`: Feature brainstorming
- `brainstorm/app_outline.txt`: Initial app structure
- `brainstorm/interlinear_books_qa.txt`: Q&A about interlinear reading methodology
- `brainstorm/semantic_unit_definition.txt`: Definition of semantic units for grouping

### Experimental (Python)
- `alignment-test/`: Python project experimenting with simalign algorithm for word alignment
- Uses simalign library to test automated word alignment approaches
- Research into alternatives to LLM-based alignment

## Important Implementation Details

### Translation Strategies Comparison

**1. Two-Step Translation (OpenAI/Groq)**
- Step 1: Natural translation for quality
- Step 2: Semantic alignment with grouping
- Best for: Learning semantic units
- Used by: Web server (OpenAI), Groq services

**2. Azure Hybrid (Extension)**
- Azure Translator: Thought-for-thought translation
- Groq LLM: Word-for-word alignment
- Parallel API calls with graceful degradation
- Best for: Maximum quality + detailed alignment
- Used by: Chrome extension (current)

**3. Dual Translation**
- Both translations in single LLM call
- Thought-for-thought + Word-for-word
- Best for: Efficiency, seeing both approaches
- Used by: Experimental content scripts

**4. Word-for-Word Literal**
- Maintains exact source word order
- Each word aligned individually
- Best for: Understanding source language structure
- Used by: Word-for-word content script variant

### Grouped Alignments with `+` Separator

Words that form semantic units are joined with `+` symbols:
- Single words: `"hond": "dog"`
- Multi-word phrases: `"als+een": "like+a"`
- Repeated words: `"de_1": "the_1"`, `"de_2": "the_2"`
- The server/extension converts these back to spaces for display

### Position Markers for Repeated Words

When the same word appears multiple times in a sentence, position markers track each instance:
- Format: `word_1`, `word_2`, `word_3`
- Ensures every instance is aligned correctly
- Example: `"de_1": "the_1"`, `"de_2": "the_2"`
- Parsers normalize these markers to match tokenizer output

### Color-Coded Alignment (Extension)

The extension uses an 8-color palette to visually connect aligned word groups:
- Each semantic unit gets a unique color
- Colors cycle through palette: purple, blue, green, orange, pink, teal, red, yellow
- Helps learners visually track word relationships
- Implemented in `alignmentParser-azure.js` and `alignmentParser-wordforword.js`

### Tokenization & Normalization

The `tokenizer.js` utility provides Unicode-aware word splitting:
- Preserves special characters (ë, ï, ö, ü, etc.)
- Removes punctuation except apostrophes
- Used by alignment parsers to normalize LLM output to match DOM text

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

The extension has a significantly different architecture than the web app:

### Current Active Configuration
- **Content Script**: `content-azure.js` (loaded via manifest.json)
- **Styling**: `content-azure.css`
- **Translation Service**: `azureTranslationService-azure.js` (Azure + Groq hybrid)
- **Alignment Parser**: `alignmentParser-azure.js` (8-color highlighting)

### How It Works
1. **Sentence Detection**: Content script detects and wraps sentences in clickable spans
2. **User Interaction**: Click on any sentence to translate it
3. **Parallel API Calls**:
   - Azure Translator API → Thought-for-thought translation
   - Groq LLM API → Word-for-word alignment
4. **Alignment Parsing**: Parser converts alignment data to color-coded groups
5. **DOM Injection**: Translation + color-coded word pairs injected below clicked sentence
6. **Graceful Degradation**: If one API fails, still shows available translation

### Alternative Content Scripts
The project includes three content script variants (switch by editing manifest.json):

**1. content-azure.js (Current)**
- Azure + Groq hybrid
- Color-coded word alignment
- Best quality + detailed alignment
- Uses: `azureTranslationService-azure.js`, `alignmentParser-azure.js`

**2. content.js (Original)**
- Groq-only dual translation
- Thought-for-thought + Word-for-word in single call
- Good for experimentation
- Uses: `translationService.js`, `dualTranslationPrompt.js`

**3. content-wordforword.js**
- Word-for-word only variant
- Literal translation with alignment
- Best for understanding source structure
- Uses: `wordForWordTranslationService.js`, `alignmentParser-wordforword.js`

### State Management
The popup UI (`popup/popup.js`) manages:
- Extension enable/disable toggle (persisted via chrome.storage.sync)
- Language selection (Dutch or Italian)
- Clear all translations button
- Status display

### No Backend Server
Unlike the web app, the extension:
- Calls translation APIs directly from content script
- No local server required
- All API keys hardcoded in service files (dev only)
- Works on any webpage when enabled

## Switching Translation Approaches

The project supports multiple translation strategies. To switch:

### Web Server
Edit `server/index.js` to change the translation service:
```javascript
// Current: OpenAI service
const translate = require('./services/openaiTranslationService');

// Alternative: Groq two-step
// const translate = require('./services/twoStepTranslationService');

// Alternative: Groq dual translation
// const translate = require('./services/dualTranslationService');
```

### Chrome Extension
Edit `extension/manifest.json` to change content script:
```json
"content_scripts": [{
  "js": [
    // Current: Azure hybrid
    "content/content-azure.js"

    // Alternative: Dual translation
    // "content/content.js"

    // Alternative: Word-for-word only
    // "content/content-wordforword.js"
  ]
}]
```

Remember to also update the corresponding CSS file when switching content scripts.

## Language Support

The codebase has infrastructure for multiple languages:

**Currently Supported:**
- Dutch → English (primary)
- Italian → English

**Infrastructure Exists For:**
- German → English
- French → English
- Spanish → English

Language selection managed via:
- Extension popup UI (`popup/popup.js`)
- Persisted in chrome.storage.sync
- Language codes mapped in translation services

## Testing Strategy

**Server Testing (CLI)**
Test scripts bypass web UI for quick verification:
- `node test-two-step.js "Dutch sentence"` - Groq two-step
- `node test-thought.js "Dutch sentence"` - Thought-for-thought
- `node test-openai.js "Dutch sentence"` - OpenAI service

**Web App Testing**
- Navigate to `http://localhost:3000`
- Enter Dutch/Italian text
- Verify full translation + word alignments display correctly

**Extension Testing**
1. Load unpacked extension in Chrome
2. Navigate to Dutch/Italian webpage
3. Click any sentence
4. Verify:
   - Both translations appear (thought-for-thought + word-for-word)
   - Color-coded alignment matches source words
   - No duplicate highlights
   - Special characters preserved (ë, ï, etc.)

**Test Cases**
Use examples that demonstrate:
- Simple sentences: "Ik eet brood" (I eat bread)
- Compound/separable verbs: "Ik kom morgen terug" (I come tomorrow back)
- Multi-word expressions: "Ik heb geen idee" (I have no idea)
- Idioms: "Lang leek Ajax als een gewond dier te strompelen"
- Repeated words: "De man ziet de vrouw" (tests position markers)
- Special characters: "Een meisje met blauwe ogen" (tests ë, ï, ö, ü)

**Complex Test Example**
From `examples/hard_translation.txt`:
```
Lang leek Ajax als een gewond dier richting de Klassieker
te strompelen, waar een hongerig Feyenoord op ze stond te wachten.
```
Tests: separable verbs, idioms, complex structure

## Current Development Status

**Active Branch**: `method-thought-word`
**Main Branch**: `main`

**Recent Work** (from git commits):
1. Punctuation fixes in translations
2. Line break support added to display
3. Special characters handling (ë, ï, ö, ü)
4. LLM alignments for word-for-word translation (major feature)
5. Azure translations integration
6. Change underglow styling

**Current Focus**: Balancing thought-for-thought vs word-for-word translation quality

## Troubleshooting

**Server won't start**
- Check `.env` file exists with valid API keys
- Verify `npm install` completed successfully
- Check port 3000 is not already in use

**Extension not translating**
- Verify extension is enabled in popup
- Check browser console for API errors
- Verify API keys in service files are valid
- Refresh extension after code changes

**Alignment colors missing**
- Verify correct CSS file is loaded (content-azure.css for Azure variant)
- Check browser console for parser errors
- Ensure alignment data structure matches expected format

**Repeated words not aligned correctly**
- Check LLM response includes position markers (`_1`, `_2`, etc.)
- Verify parser normalizes markers correctly
- Test with `node test-two-step.js "sentence with repeated words"`

**Special characters broken (ë, ï, ö, ü)**
- Tokenizer should preserve these - check `utils/tokenizer.js`
- Verify alignment parser normalization doesn't strip diacritics
- Test with: "Een meisje met blauwe ogen"
