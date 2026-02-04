/**
 * SimAlign Translation Service
 * Uses Groq LLM for translation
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
 * Uses Groq LLM for T4T (thought-for-thought) translations
 *
 * @param {string} text - The text to translate
 * @param {string} sourceLang - Source language (e.g., 'Dutch')
 * @param {string} targetLang - Target language (e.g., 'English')
 * @returns {Promise<Object>} - Result with translations and alignments
 */
async function translateWithSimAlign(text, sourceLang = 'Dutch', targetLang = 'English') {
  if (!text || text.trim().length === 0) {
    throw new Error('No text provided for translation');
  }

  try {
    // Step 1: Get T4T translation from Groq
    const t4tResult = await translateGroqNoAlignment(text, sourceLang, targetLang);
    const t4tTranslation = t4tResult.translated;

    // Step 2: Get alignments for translation
    const sourceTokens = tokenize(text);
    const t4tTokens = tokenize(t4tTranslation);

    let t4tAlignmentGroups = [];

    try {
      const alignResult = await getSimAlignments(sourceTokens, t4tTokens);
      t4tAlignmentGroups = convertSimAlignToGroups(alignResult, sourceTokens, t4tTokens);
    } catch (alignError) {
      console.error('SimAlign alignment failed:', alignError);
      // Continue with empty alignments
    }

    return {
      original: text,
      translations: {
        t4t: {
          translated: t4tTranslation,
          alignmentGroups: t4tAlignmentGroups,
          targetTokens: t4tTokens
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
 * Translate using Groq LLM API via local proxy (thought-for-thought translation)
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

