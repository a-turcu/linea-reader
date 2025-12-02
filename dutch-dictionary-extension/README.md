# Dutch Learner Chrome Extension

A Chrome extension that helps English speakers learn Dutch vocabulary through "productive struggle" exercises while reading web content.

## Features

- **Click-to-Learn**: Click on Dutch words while browsing to start vocabulary exercises
- **Productive Struggle**: Learn through context, definitions, and examples rather than instant translation
- **Progress Tracking**: Track your learning progress with daily and total word counts
- **Local Storage**: All data stored locally for privacy
- **Keyboard Shortcuts**: Quick toggle with Ctrl+Shift+D

## How It Works

1. **Activate Learning Mode**: Click the extension icon or use Ctrl+Shift+D to toggle learning mode
2. **Select Words**: Click on Dutch words you don't know while browsing
3. **Learn Through Context**: Use Dutch definitions, synonyms, and examples to understand meaning
4. **Test Yourself**: Enter your English translation guess
5. **Track Progress**: Mark words as learned and track your vocabulary growth

## Installation

### For Development/Testing:

1. Download or clone this extension folder
2. Open Chrome and go to `chrome://extensions/`
3. Enable "Developer mode" in the top right
4. Click "Load unpacked" and select the `dutch-learner-extension` folder
5. The extension icon should appear in your toolbar

### Usage:

1. Navigate to any Dutch webpage
2. Click the Dutch Learner extension icon to activate learning mode
3. Click on Dutch words you want to learn
4. Complete the vocabulary exercises in the sidebar
5. Track your progress through the popup interface

## Dictionary APIs

The extension currently uses mock data for demonstrations. To integrate real Dutch-English translation APIs, you can:

1. **PONS Dictionary API**: Professional dictionary service with 20 languages
2. **Lexicala API**: Comprehensive dictionary API supporting 50+ languages  
3. **linguatools Dictionary API**: Free tier available with 1000 requests/month
4. **Cambridge Dictionary**: Web scraping option for fallback translations

## File Structure

```
dutch-learner-extension/
├── manifest.json              # Extension configuration
├── content-scripts/
│   ├── content.js            # Word selection and highlighting
│   └── content.css           # Styling for highlighted words
├── sidebar/
│   ├── sidebar.html          # Vocabulary exercise interface
│   ├── sidebar.js            # Exercise logic and API calls
│   └── sidebar.css           # Sidebar styling
├── background/
│   └── background.js         # Service worker for data management
├── popup/
│   ├── popup.html            # Extension popup interface
│   ├── popup.js              # Popup functionality
│   └── popup.css             # Popup styling
└── assets/
    └── icons/                # Extension icons (16px, 32px, 48px, 128px)
```

## Features in Detail

### Productive Struggle Methodology
- Shows Dutch definitions using simpler vocabulary
- Provides synonyms and context examples
- Requires active translation attempts before revealing answers
- Contextual learning preserves word usage patterns

### Word Detection
- Identifies likely Dutch words using linguistic patterns
- Supports compound words and Dutch-specific letter combinations
- Preserves context from original webpage

### Progress Tracking
- Local storage for privacy
- Daily and cumulative word counters
- Export functionality for backup
- Learning session history

## Keyboard Shortcuts

- `Ctrl+Shift+D` (Windows/Linux) or `Cmd+Shift+D` (Mac): Toggle learning mode

## Privacy

All data is stored locally in your browser. No personal information or vocabulary data is sent to external servers.

## Browser Compatibility

- Chrome (Manifest V3)
- Chromium-based browsers (Edge, Brave, etc.)

## Contributing

To contribute to this extension:

1. Fork the repository
2. Create a feature branch
3. Test your changes thoroughly
4. Submit a pull request with detailed description

## License

This project is open source. See LICENSE file for details.

## Support

For issues or feature requests, please use the extension's feedback system or contact the development team.