# Interlinear Translator - Chrome Extension

A Chrome extension that enables on-page interlinear translations. Click any sentence to see word-by-word translations appear directly below without disrupting the page layout.

## Features

- **One-Click Translation**: Click any paragraph or sentence to translate it
- **Word-Aligned Display**: See original words above their translations
- **No Layout Disruption**: Translations push content down naturally - no overlap
- **Clean UI**: Purple-themed, modern interface
- **Easy Management**: Clear all translations with one button
- **Smart Detection**: Automatically detects clickable text elements

## Installation

### Load Unpacked Extension (Development)

1. Open Chrome and navigate to `chrome://extensions/`
2. Enable "Developer mode" (toggle in top-right corner)
3. Click "Load unpacked"
4. Select the `extension` folder from this project
5. The extension should now appear in your extensions list

### Using the Extension

1. Navigate to any webpage with Dutch text (e.g., a Dutch news site or Wikipedia article)
2. Click on any paragraph or sentence
3. Wait a moment for the translation to appear below
4. The sentence will be underlined in purple to show it's been translated
5. Click the extension icon to open the popup
6. Use "Clear All Translations" to remove all translations from the page

## Project Structure

```
extension/
├── manifest.json              # Extension configuration
├── popup/
│   ├── popup.html            # Extension popup UI
│   ├── popup.js              # Popup logic
│   └── popup.css             # Popup styling
├── content/
│   ├── content.js            # Main content script
│   └── content.css           # Injected styles
├── services/
│   └── translationService.js # Groq API integration
├── utils/
│   └── sentenceDetector.js   # Sentence detection (currently unused)
├── prompts/
│   └── template.txt          # LLM prompt template
└── icons/
    └── .placeholder          # Icon placeholder info
```

## Technical Details

### Translation Service

- Uses **Groq API** with Llama 3.1 8B Instant model
- Implements interlinear translation with word-by-word alignment
- Handles idioms and multi-word expressions
- Returns JSON with aligned word arrays

### Current Configuration

- **Source Language**: Dutch (hardcoded)
- **Target Language**: English (hardcoded)
- **API Key**: Embedded in code (development only - NOT SECURE for production)

### How It Works

1. **Content Script Injection**: When you visit a webpage, `content.js` is injected
2. **Element Detection**: The script finds all text-containing elements (paragraphs, divs, etc.)
3. **Click Handler**: Each element gets a click handler
4. **Translation Request**: On click, text is sent to Groq API
5. **Rendering**: Translation is rendered as word pairs below the original
6. **Layout Preservation**: CSS ensures content flows naturally without overlap

## Development

### Key Files to Modify

**To change languages**:
- Edit `extension/content/content.js` line 68: change `'Dutch'` and `'English'`
- Update `extension/popup/popup.html` lines 18-23 to reflect new languages

**To change API key**:
- Edit `extension/services/translationService.js` line 7
- ⚠️ **Security Warning**: Hardcoded API keys are visible to anyone who installs the extension

**To change styling**:
- Edit `extension/content/content.css` for translation display
- Edit `extension/popup/popup.css` for popup appearance
- Main color: `#8b6bb7` (purple)

### Testing

1. Make changes to extension files
2. Go to `chrome://extensions/`
3. Click the refresh icon on the Interlinear Translator card
4. Reload any webpage where you're testing
5. Check browser console (F12) for errors or logs

### Debugging

- Open Chrome DevTools (F12) on any webpage to see content script logs
- Right-click extension icon → "Inspect popup" to debug popup
- Look for console messages starting with "Interlinear Translator:"

## Known Limitations

### Current Version

- **Hardcoded Languages**: Only Dutch → English
- **Embedded API Key**: Not secure for production use
- **Basic Sentence Detection**: Relies on clicking entire paragraphs/elements
- **No Caching**: Each click makes a new API call
- **No Configuration**: Cannot change settings without editing code

### Edge Cases

- Very long paragraphs may take time to translate
- Complex HTML structures might not detect sentences perfectly
- Some websites with dynamic content may need page refresh
- Protected/restricted content areas won't be clickable

## Future Enhancements

Potential improvements for future versions:

- [ ] User-configurable API key (stored securely in Chrome storage)
- [ ] Language selector in popup
- [ ] Better sentence detection (ML-based or improved regex)
- [ ] Translation caching to reduce API calls
- [ ] Keyboard shortcuts
- [ ] Settings page for customization
- [ ] Support for more language pairs
- [ ] Offline mode with cached common translations
- [ ] Dark mode improvements

## Security Note

⚠️ **IMPORTANT**: This extension currently has the API key hardcoded in `services/translationService.js`. This is **only suitable for development and personal use**.

**DO NOT**:
- Publish this extension to Chrome Web Store with hardcoded keys
- Share the extension with others (they'll have access to your API key)
- Use this in production without implementing secure key storage

**For production**, implement one of these approaches:
1. User provides their own API key (stored in Chrome's sync storage)
2. Backend proxy server that handles API calls securely
3. Chrome identity API for authenticated access to your backend

## Troubleshooting

**Extension not loading**:
- Check `chrome://extensions/` for errors
- Ensure manifest.json is valid JSON
- Verify all file paths in manifest are correct

**Translations not appearing**:
- Check browser console for errors
- Verify API key is valid
- Check network tab for failed API requests
- Ensure webpage has clickable text elements

**Popup not working**:
- Right-click extension icon → "Inspect popup"
- Check for JavaScript errors in popup console
- Verify popup files exist and paths are correct

**Styling issues**:
- Some websites have very strong CSS that may override extension styles
- Check content.css - all rules use `!important` to ensure precedence
- Some sites may use shadow DOM which prevents style injection

## License

This project is part of the larger "reader" project for language learning.

## Credits

Built using:
- Groq API (Llama 3.1 8B Instant model)
- Chrome Extensions Manifest V3
- Vanilla JavaScript (no frameworks)

---

For questions or issues, refer to the main project README or create an issue in the repository.
