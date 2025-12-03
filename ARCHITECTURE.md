# Interlinear Translation Web App - Architecture

## Overview
This document outlines the technical architecture and decisions for the interlinear translation web application. This serves as a baseline for future improvements.

## System Architecture

```
┌─────────────────┐
│    Frontend     │
│  (HTML/CSS/JS)  │
└────────┬────────┘
         │ HTTP
         ▼
┌─────────────────┐
│  Backend API    │
│   (Express)     │
└────────┬────────┘
         │
    ┌────┴────┐
    ▼         ▼
┌────────┐ ┌──────────────────┐
│ Trans. │ │ Word Alignment   │
│Service │ │   Algorithm      │
└───┬────┘ └──────────────────┘
    │
    ▼
┌─────────────────────┐
│ Google Translate API│
└─────────────────────┘
```

## Component Breakdown

### 1. Backend Server (Express)
**Location**: `server/index.js`

**Purpose**: Provides REST API endpoint for translation requests and keeps API keys secure.

**Responsibilities**:
- Load environment variables (GOOGLE_TRANSLATE_API_KEY)
- Expose `/api/translate` endpoint
- Orchestrate translation service and word alignment
- Serve static frontend files

**Decision Rationale**:
- **Why Express?** Lightweight, simple setup for a small app
- **Why backend?** API keys must never be exposed to client-side code
- **Future improvement**: Add rate limiting, caching, error logging

### 2. Translation Service Client
**Location**: `server/services/translationService.js`

**Purpose**: Encapsulates all Google Translate API communication.

**Responsibilities**:
- Make HTTP requests to Google Translate API
- Handle API errors and retries
- Return translated text

**Decision Rationale**:
- **Why separate module?** Isolation allows easy replacement with other translation providers later
- **Why Google Translate API v2?** Simple REST interface, reliable, good quality
- **Current limitation**: No word-level alignment data from API
- **Future improvement**: Consider Google Cloud Translation Advanced API for better alignment, or add caching layer

### 3. Word Alignment Algorithm
**Location**: `server/services/wordAlignment.js`

**Purpose**: Align Dutch words with English translations in a 1:1 mapping.

**Current Implementation**: **Length-based matching**
- Split both texts into word tokens
- Sort words by length (descending)
- Match longest Dutch word with longest English word
- Continue until all words are paired

**Decision Rationale**:
- **Why length-based?** Simple, deterministic, no external dependencies
- **Known limitations**:
  - Ignores word order completely
  - Fails for sentences where length correlation is poor
  - No handling of articles (de/het → the)
  - No idiom detection
- **Future improvements**:
  1. Position-based heuristic (like POC)
  2. Levenshtein distance for similar words
  3. Use word embeddings or ML models
  4. Integrate with alignment APIs (e.g., Awesome Align)
  5. Handle idioms with dictionary lookup

### 4. Frontend UI
**Location**: `public/index.html`, `public/app.js`, `public/styles.css`

**Purpose**: User interface for inputting Dutch text and displaying interlinear translations.

**Components**:
- **Input Area**: Textarea for pasting Dutch text
- **Translate Button**: Triggers translation request
- **Display Area**: Shows interlinear word-by-word translation

**Decision Rationale**:
- **Why vanilla JS?** No framework overhead for simple app
- **Why separate CSS file?** Better organization, easier styling updates
- **Display format**: Vertical word pairs using Flexbox (from POC)
- **Future improvements**:
  - Add loading spinner
  - Support multiple language pairs
  - Add copy/export functionality
  - Highlight idioms when detected

### 5. Project Structure

```
reader/
├── server/
│   ├── index.js                    # Express server entry point
│   └── services/
│       ├── translationService.js   # Google Translate API client
│       └── wordAlignment.js        # Alignment algorithm
├── public/
│   ├── index.html                  # Frontend UI
│   ├── app.js                      # Frontend JavaScript
│   └── styles.css                  # Styling
├── .env                            # Environment variables (gitignored)
├── .gitignore                      # Ignore sensitive files
├── package.json                    # Node dependencies
└── ARCHITECTURE.md                 # This file
```

## Technical Decisions Summary

| Decision | Choice | Rationale | Future Consideration |
|----------|--------|-----------|---------------------|
| **Backend Framework** | Express.js | Simple, lightweight, minimal setup | Consider Fastify for better performance |
| **Translation Provider** | Google Translate API v2 | Reliable, good quality, simple REST API | Explore Advanced API for alignment data |
| **Alignment Algorithm** | Length-based matching | Simple baseline, no dependencies | Upgrade to position-based or ML model |
| **Frontend Framework** | Vanilla JavaScript | No build step, minimal complexity | Consider React/Vue for richer features |
| **API Key Management** | .env + dotenv | Standard practice, secure | Consider cloud secret management |
| **Idiom Handling** | None (v1) | Simplify initial implementation | Add dictionary lookup + auto-detection |

## Known Limitations (v1)

1. **Word alignment is naive**: Length-based matching ignores sentence structure and context
2. **No idiom detection**: All text treated as literal word-by-word
3. **No error handling UI**: Users won't see helpful error messages
4. **No caching**: Every request hits the Google Translate API
5. **Single language pair**: Only Dutch → English supported
6. **No authentication**: Anyone with app access can use it

## Immediate Next Steps After v1

1. **Test with real sentences**: Identify common failure cases
2. **Improve alignment**: Switch to position-based heuristic from POC
3. **Add idiom dictionary**: Pre-defined Dutch idioms with translations
4. **UI improvements**: Loading states, error messages, better styling
5. **Performance**: Add response caching to reduce API calls

## Long-term Vision

- Chrome extension for in-page translation
- Support for multiple language pairs
- User accounts and saved translations
- Advanced alignment using ML models
- Real-time translation as user types
- Mobile-friendly responsive design
