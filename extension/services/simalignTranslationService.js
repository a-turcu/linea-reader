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
 * Now fetches both Azure and Groq translations
 *
 * @param {string} text - The text to translate
 * @param {string} sourceLang - Source language (e.g., 'Dutch')
 * @param {string} targetLang - Target language (e.g., 'English')
 * @returns {Promise<Object>} - Result with both translations and alignments
 */
async function translateWithSimAlign(text, sourceLang = 'Dutch', targetLang = 'English') {
  if (!text || text.trim().length === 0) {
    throw new Error('No text provided for translation');
  }

  try {
    // Step 1: Get both Azure and Groq translations in parallel
    const [azureResult, groqResult] = await Promise.all([
      translateAzureNoAlignment(text, sourceLang, targetLang),
      translateGroqNoAlignment(text, sourceLang, targetLang)
    ]);

    const azureTranslation = azureResult.translated;
    const groqTranslation = groqResult.translated;

    // Step 2: Get alignments for both translations
    const sourceTokens = tokenize(text);
    const azureTokens = tokenize(azureTranslation);
    const groqTokens = tokenize(groqTranslation);

    let azureAlignmentGroups = [];
    let groqAlignmentGroups = [];

    try {
      const [azureAlignResult, groqAlignResult] = await Promise.all([
        getSimAlignments(sourceTokens, azureTokens),
        getSimAlignments(sourceTokens, groqTokens)
      ]);

      azureAlignmentGroups = convertSimAlignToGroups(azureAlignResult, sourceTokens, azureTokens);
      groqAlignmentGroups = convertSimAlignToGroups(groqAlignResult, sourceTokens, groqTokens);
    } catch (alignError) {
      console.error('SimAlign alignment failed:', alignError);
      // Continue with empty alignments
    }

    return {
      original: text,
      translations: {
        azure: {
          translated: azureTranslation,
          alignmentGroups: azureAlignmentGroups,
          targetTokens: azureTokens
        },
        groq: {
          translated: groqTranslation,
          alignmentGroups: groqAlignmentGroups,
          targetTokens: groqTokens
        }
      },
      sourceTokens: sourceTokens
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

/**
 * Translate using Groq LLM API via local proxy (word-for-word translation)
 * Routes through background service worker
 *
 * @param {string} text - Text to translate
 * @param {string} sourceLang - Source language (e.g., 'Dutch')
 * @param {string} targetLang - Target language (e.g., 'English')
 * @returns {Promise<Object>} - { translated: string }
 */
async function translateGroqNoAlignment(text, sourceLang, targetLang) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(
      {
        action: 'translateGroq',
        data: {
          text: text,
          source_lang: sourceLang,
          target_lang: targetLang,
          system_prompt: WORD_ONLY_SYSTEM_PROMPT,
          user_template: WORD_ONLY_USER_TEMPLATE
        }
      },
      (response) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        if (response && response.success) {
          resolve({ translated: response.data.word_for_word });
        } else {
          reject(new Error(response?.error || 'Groq translation failed'));
        }
      }
    );
  });
}

