/**
 * SimAlign Translation Service
 * Uses Azure for thought-for-thought translation (no alignment)
 * Uses Groq LLM for word-for-word translation (no alignment)
 * Uses SimAlign API for alignments on both translations
 */

// API calls are proxied through the background service worker -> simalign-server
// API keys are stored in simalign-server/.env (not in extension)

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
 * @returns {Promise<Object>} - Combined result with translations and simalign alignments
 */
async function translateWithSimAlign(text, sourceLang = 'Dutch', targetLang = 'English') {
  if (!text || text.trim().length === 0) {
    throw new Error('No text provided for translation');
  }

  try {
    // Step 1: Get both translations in parallel (no alignments from APIs)
    const [azureResult, groqResult] = await Promise.allSettled([
      translateAzureNoAlignment(text, sourceLang, targetLang),
      translateGroqWordOnly(text, sourceLang, targetLang)
    ]);

    const response = {
      original: text,
      thoughtForThought: null,
      wordForWord: null,
      thoughtAlignments: null,
      wordAlignments: null,
      errors: []
    };

    // Extract translations
    if (azureResult.status === 'fulfilled') {
      response.thoughtForThought = azureResult.value;
    } else {
      console.error('Azure translation failed:', azureResult.reason);
      response.errors.push({ service: 'Azure', error: azureResult.reason.message });
    }

    if (groqResult.status === 'fulfilled') {
      response.wordForWord = groqResult.value;
    } else {
      console.error('Groq translation failed:', groqResult.reason);
      response.errors.push({ service: 'Groq', error: groqResult.reason.message });
    }

    // If both translations failed, throw error
    if (!response.thoughtForThought && !response.wordForWord) {
      throw new Error('Both translation services failed');
    }

    // Step 2: Get alignments from simalign for available translations
    try {
      const alignments = await getHybridAlignments(
        text,
        response.thoughtForThought?.translated || '',
        response.wordForWord?.wordForWord || ''
      );

      if (response.thoughtForThought) {
        response.thoughtAlignments = alignments.thoughtAlignments;
      }
      if (response.wordForWord) {
        response.wordAlignments = alignments.wordAlignments;
      }
    } catch (alignError) {
      console.error('SimAlign alignment failed:', alignError);
      response.errors.push({ service: 'SimAlign', error: alignError.message });
      // Continue without alignments - translations are still useful
    }

    return response;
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
 * Translate using Groq LLM via local proxy for word-for-word (translation only, no alignment)
 * Routes through background service worker
 *
 * @param {string} text - Text to translate
 * @param {string} sourceLang - Source language
 * @param {string} targetLang - Target language
 * @returns {Promise<Object>} - { wordForWord: string }
 */
async function translateGroqWordOnly(text, sourceLang, targetLang) {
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
          console.log('Groq word-only response:', response.data.word_for_word);
          resolve({ wordForWord: response.data.word_for_word });
        } else {
          reject(new Error(response?.error || 'Groq translation failed'));
        }
      }
    );
  });
}

