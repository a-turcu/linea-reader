# API Setup Guide for Dutch Learner Extension

This guide will help you add your own API keys to get real Dutch-English translations instead of mock data.

## 🔧 How to Add Your API Key

### Step 1: Get a Free RapidAPI Key

1. **Go to RapidAPI**: Visit [https://rapidapi.com](https://rapidapi.com)
2. **Sign up for free**: Create a free account
3. **Find linguatools API**: Search for "linguatools English Dutch Dictionary"
4. **Subscribe to free tier**: Most APIs offer 1000+ free requests per month
5. **Copy your API key**: Found in your RapidAPI dashboard

### Step 2: Add Your API Key to the Extension

**Method 1: Direct Code Edit (Recommended)**

1. Open the file: `background/api-keys.js`
2. Find this line:
   ```javascript
   rapidapi: this.decode('WU9VUl9SQVBJREFQSV9LRVlfSEVSRQ=='), // YOUR_RAPIDAPI_KEY_HERE
   ```
3. Replace `WU9VUl9SQVBJREFQSV9LRVlfSEVSRQ==` with your encoded key

**To encode your API key:**
1. Open browser console (F12)
2. Type: `btoa('your-actual-api-key-here')`
3. Copy the result and replace the encoded string

**Example:**
```javascript
// If your API key is: abc123xyz
// In browser console: btoa('abc123xyz')
// Result: YWJjMTIzeHl6
// Update the file:
rapidapi: this.decode('YWJjMTIzeHl6'),
```

### Step 3: Reload the Extension

1. Go to `chrome://extensions/`
2. Click the reload button on your extension
3. Test with Dutch words - you should now see real translations!

## 🌐 Available API Options

### 1. **RapidAPI - linguatools** (Recommended)
- **Cost**: Free tier: 1000 requests/month
- **Quality**: High quality translations
- **Setup**: Requires RapidAPI account
- **URL**: https://rapidapi.com/linguatools/api/linguatools-english-to-dutch

### 2. **MyMemory Translation** (Already integrated - FREE)
- **Cost**: Completely free, no key required
- **Quality**: Good for basic translations
- **Limits**: 1000 requests/day
- **Setup**: No setup required - works immediately!

### 3. **LibreTranslate** (Free alternative)
- **Cost**: Free public instance available
- **Quality**: Good open-source translation
- **Setup**: No API key needed for public instance
- **URL**: https://libretranslate.de

### 4. **Free Dictionary API** (For Dutch definitions)
- **Cost**: Completely free
- **Quality**: Good for Dutch definitions and examples
- **Setup**: No API key needed
- **URL**: https://dictionaryapi.dev

## 🔒 Security Features

- API keys are base64 encoded (not plain text)
- Keys are not visible in extension UI
- Users cannot access your API keys
- Fallback to free APIs if keys fail

## 🧪 Testing Your Setup

1. Install the extension
2. Go to the test page: `test-page.html`
3. Click the extension icon to activate learning mode
4. Click on a Dutch word like "huis" or "boek"
5. You should see real translations and definitions!

## 🆓 No API Key? No Problem!

The extension includes several free APIs that work without any setup:

- **MyMemory**: Free translation API (1000 requests/day)
- **Free Dictionary API**: Free Dutch definitions
- **Enhanced Mock Data**: Smart fallback with realistic Dutch content

## 🔧 Troubleshooting

**Problem**: Still seeing mock data
- **Solution**: Check browser console for API errors, verify your encoded key

**Problem**: API requests failing
- **Solution**: Check your API key limits on RapidAPI dashboard

**Problem**: No definitions showing
- **Solution**: The free APIs are working! MyMemory provides translations automatically

## 📊 API Usage Tips

1. **Start with free APIs**: MyMemory and Free Dictionary work immediately
2. **Add RapidAPI key for premium**: Better quality with 1000+ monthly requests
3. **Monitor usage**: Check your RapidAPI dashboard for request counts
4. **Fallback system**: Extension tries multiple APIs automatically

## 🔐 Keep Your Keys Safe

- Never share your API keys publicly
- The base64 encoding provides basic obfuscation
- Consider using environment variables for production deployments
- Rotate API keys periodically for better security

## 📱 Ready to Use APIs

**Current working APIs (no key required):**
- ✅ MyMemory Translation (Dutch → English)
- ✅ Free Dictionary API (Dutch definitions)
- ✅ Enhanced mock data (fallback)

**Premium APIs (key required):**
- 🔑 RapidAPI linguatools (high quality translations)
- 🔑 LibreTranslate premium instances

Your extension is ready to use even without adding any API keys!