/**
 * Translation Service
 *
 * Handles communication with Google Translate API.
 * Encapsulated in a module for easy replacement with other providers.
 */

const https = require('https');

/**
 * Translates Dutch text to English using Google Translate API v2
 *
 * @param {string} dutchText - The Dutch text to translate
 * @param {string} apiKey - Google Translate API key
 * @returns {Promise<string>} - The English translation
 */
async function translate(dutchText, apiKey) {
  const url = `https://translation.googleapis.com/language/translate/v2?key=${apiKey}`;

  const postData = JSON.stringify({
    q: dutchText,
    source: 'nl',  // Dutch
    target: 'en',  // English
    format: 'text'
  });

  return new Promise((resolve, reject) => {
    const options = {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(postData)
      }
    };

    const req = https.request(url, options, (res) => {
      let data = '';

      res.on('data', (chunk) => {
        data += chunk;
      });

      res.on('end', () => {
        try {
          const response = JSON.parse(data);

          // Handle API errors
          if (response.error) {
            reject(new Error(`Google Translate API error: ${response.error.message}`));
            return;
          }

          // Extract translated text
          if (response.data && response.data.translations && response.data.translations.length > 0) {
            resolve(response.data.translations[0].translatedText);
          } else {
            reject(new Error('Unexpected API response format'));
          }
        } catch (error) {
          reject(new Error(`Failed to parse API response: ${error.message}`));
        }
      });
    });

    req.on('error', (error) => {
      reject(new Error(`Network error: ${error.message}`));
    });

    req.write(postData);
    req.end();
  });
}

module.exports = {
  translate
};
