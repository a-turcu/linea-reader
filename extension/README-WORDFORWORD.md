# Word-for-Word Translation Mode

This is a simplified version of the extension that only shows word-for-word (literal) translations.

## Files

### Word-for-Word Only Version:
- `prompts/wordForWordPrompt.js` - Simplified prompt requesting only literal translation
- `services/wordForWordTranslationService.js` - Service that calls API for word-for-word translation
- `content/content-wordforword.js` - Content script for simplified display
- `content/content-wordforword.css` - Simplified styling

### Dual Translation Version (Original):
- `prompts/twoStepTranslationPrompt.js` - Dual translation prompt
- `services/translationService.js` - Dual translation service
- `content/content.js` - Dual translation content script
- `content/content.css` - Dual translation styling

## To Use Word-for-Word Mode

Update `manifest.json` to use the word-for-word files:

```json
"content_scripts": [
  {
    "matches": ["<all_urls>"],
    "js": [
      "prompts/wordForWordPrompt.js",
      "services/wordForWordTranslationService.js",
      "content/content-wordforword.js"
    ],
    "css": ["content/content-wordforword.css"]
  }
]
```

## Advantages of Word-for-Word Mode

1. **Simpler prompt** - Only requests one translation type
2. **Faster response** - Less text to generate
3. **Lower token usage** - Smaller API responses
4. **Perfect alignment** - As proven by simalign tests, word-for-word maintains perfect sequential alignment
5. **Cleaner display** - Only shows what's needed for structure learning

## Display Format

```
Original sentence here.
  Literal translation maintaining word order here.

Next sentence here.
  Literal translation here.
```

The word-for-word translation appears in green italics below each sentence.
