/**
 * SimAlign Translation Service
 * Uses Azure for translation
 * Uses SimAlign API for alignments
 */

// API calls are proxied through the background service worker -> server
// API keys are stored in server/.env (not in extension)

// Language code mapping
const SIMALIGN_LANGUAGE_CODES = {
  'Dutch': 'nl',
  'English': 'en',
  'Italian': 'it',
  'German': 'de',
  'French': 'fr',
  'Spanish': 'es'
};

/**
 * Main entry point: Get translations and alignments using simalign
 *
 * @param {string} text - The text to translate
 * @param {string} sourceLang - Source language (e.g., 'Dutch')
 * @param {string} targetLang - Target language (e.g., 'English')
 * @returns {Promise<Object>} - Result with translation and alignments
 */
async function translateWithSimAlign(text, sourceLang = 'Dutch', targetLang = 'English') {
  if (!text || text.trim().length === 0) {
    throw new Error('No text provided for translation');
  }

  try {
    // Step 1: Get Azure translation
    const azureResult = await translateAzureNoAlignment(text, sourceLang, targetLang);
    const translatedText = azureResult.translated;

    // Step 2: Get alignments using SimAlign
    const sourceTokens = tokenize(text);
    const targetTokens = tokenize(translatedText);
    
    let alignmentGroups = [];
    try {
      const alignResult = await getSimAlignments(sourceTokens, targetTokens);
      alignmentGroups = convertSimAlignToGroups(alignResult, sourceTokens, targetTokens);
    } catch (alignError) {
      console.error('SimAlign alignment failed:', alignError);
      // Continue with empty alignments
    }

    return {
      original: text,
      translated: translatedText,
      alignmentGroups: alignmentGroups,
      sourceTokens: sourceTokens,
      targetTokens: targetTokens
    };
  } catch (error) {
    console.error('Translation error:', error);
    throw error;
  }
}

/**
 * Translate using Azure API via local proxy (translation only, no alignment)
 * Routes through background service worker
 *
 * @param {string} text - Text to translate
 * @param {string} sourceLang - Source language
 * @param {string} targetLang - Target language
 * @returns {Promise<Object>} - { translated: string }
 */
async function translateAzureNoAlignment(text, sourceLang, targetLang) {
  const sourceCode = SIMALIGN_LANGUAGE_CODES[sourceLang] || 'nl';
  const targetCode = SIMALIGN_LANGUAGE_CODES[targetLang] || 'en';

  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(
      {
        action: 'translateAzure',
        data: {
          text: text,
          source_lang: sourceCode,
          target_lang: targetCode
        }
      },
      (response) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        if (response && response.success) {
          resolve({ translated: response.data.translated });
        } else {
          reject(new Error(response?.error || 'Azure translation failed'));
        }
      }
    );
  });
}

