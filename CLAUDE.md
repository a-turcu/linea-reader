# Interlinear Reader - Dutch to English

A web application for displaying word-by-word interlinear translations to help language learners maintain reading flow.

## Features

- Paste Dutch text and get instant English translations
- Word-by-word interlinear display (original above, translation below)
- Simple, clean user interface
- Powered by Google Translate API

## Project Structure

```
reader/
├── server/
│   ├── index.js                    # Express server
│   └── services/
│       ├── translationService.js   # Google Translate API client
│       └── wordAlignment.js        # Word alignment algorithm
├── public/
│   ├── index.html                  # Frontend UI
│   ├── app.js                      # Frontend JavaScript
│   └── styles.css                  # Styling
├── .env                            # Environment variables
├── package.json                    # Dependencies
├── ARCHITECTURE.md                 # Technical architecture docs
└── README.md                       # This file
```

## Setup

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Configure API key**:
   - The `.env` file should already contain your `GOOGLE_TRANSLATE_API_KEY`
   - If not, add it: `GOOGLE_TRANSLATE_API_KEY=your_key_here`

3. **Start the server**:
   ```bash
   npm start
   ```

4. **Open in browser**:
   - Navigate to `http://localhost:3000`

## Usage

1. Enter or paste Dutch text in the input area
2. Click "Translate" (or press Ctrl+Enter / Cmd+Enter)
3. View the interlinear translation below

## Current Implementation

### Translation Service
- Uses Google Translate API v2 for Dutch → English translation
- Handles API errors gracefully
- Encapsulated in `translationService.js` for easy provider swapping

### Word Alignment Algorithm
- **Current**: Simple length-based matching
- Sorts words by length and pairs them
- **Known limitation**: Ignores word order and context
- **Documented in**: `ARCHITECTURE.md` for future improvement

### Frontend
- Vanilla JavaScript (no framework)
- Clean, responsive design
- Purple-ish color (#8b6bb7) for translations as specified

## Testing

Test the API directly:
```bash
curl -X POST http://localhost:3000/api/translate \
  -H "Content-Type: application/json" \
  -d '{"text":"Ik heb geen idee"}'
```

Example sentences to try:
- "Ik heb geen idee." (I have no idea.)
- "Vandaag ga ik naar de winkel." (Today I'm going to the store.)
- "Het boek is interessant." (The book is interesting.)

## Known Limitations

See `ARCHITECTURE.md` for detailed discussion of current limitations and planned improvements.

**Key limitations**:
1. Word alignment is length-based, not context-aware
2. No idiom detection or handling
3. No caching (every request hits the API)
4. Only supports Dutch → English

## Future Improvements

See `ARCHITECTURE.md` for comprehensive improvement roadmap.

**Immediate priorities**:
1. Upgrade to position-based word alignment
2. Add idiom dictionary
3. Improve error handling in UI
4. Add response caching

## Development

Run in development mode with auto-reload:
```bash
npm run dev
```

## API Endpoints

- `POST /api/translate` - Translate Dutch text
  - Body: `{ "text": "Dutch text here" }`
  - Response: `{ "original": "...", "translated": "...", "aligned": [...] }`

- `GET /api/health` - Health check
  - Response: `{ "status": "ok", "timestamp": "..." }`

## License

MIT
