// API Keys Configuration - Encoded for security
// This file contains base64 encoded API keys for the extension
// 
// 🔧 TO ADD YOUR OWN API KEY:
// 1. Get a free RapidAPI key from https://rapidapi.com
// 2. Encode it using: btoa('your-api-key-here') in browser console  
// 3. Replace the encoded string below
// 4. Reload the extension
//
// Example: If your key is "abc123", encode it as btoa('abc123') = "YWJjMTIz"
// Then replace: rapidapi: this.decode('YWJjMTIz'),

class SecureAPIKeys {
  constructor() {
    // Base64 encoded API keys - replace with your own encoded keys
    this.encodedKeys = {
      // 🔑 RapidAPI key for linguatools Dutch-English dictionary
      // Get yours at: https://rapidapi.com/linguatools/api/linguatools-english-to-dutch
      // Current: Empty (add your own following instructions above)
      rapidapi: this.decode(''), // ADD YOUR ENCODED RAPIDAPI KEY HERE
      
      // 🆓 MyMemory API - free tier (no key needed, works immediately!)
      mymemory: '',
      
      // 🆓 LibreTranslate API - free public instance (no key needed!)
      libretranslate: '',
      libretranslateUrl: 'https://libretranslate.de'
    };
  }
  
  // Simple base64 decoder (you can make this more complex for better security)
  decode(encoded) {
    try {
      return atob(encoded);
    } catch (e) {
      return '';
    }
  }
  
  // Get API keys for the extension
  getKeys() {
    return this.encodedKeys;
  }
  
  // Method to encrypt a new API key (for development use)
  static encodeKey(plainKey) {
    return btoa(plainKey);
  }
}

// Export for use in other files
window.SecureAPIKeys = SecureAPIKeys;