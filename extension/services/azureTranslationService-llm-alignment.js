/**
 * Azure Translation Service with LLM-Based Alignment
 * Makes parallel calls to:
 * - Azure Translator (thought-for-thought translation)
 * - Groq LLM (alignment between original and thought-for-thought)
 * - Groq LLM (word-for-word translation with alignments)
 *
 * Note: Prompts are loaded from extension/prompts/ via manifest.json content_scripts
 */

// Embedded API keys (development only - not secure for production)
const GROQ_API_KEY = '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';
const AZURE_API_KEY = '1e1i2K5KBOyePfykOcCDqwHqPTEAN7QkWLKb6HXyaARKDGFMdEFqJQQJ99BLAC5RqLJXJ3w3AAAAACOG48Gc';
const AZURE_REGION = 'westeurope';

// Azure endpoint
const AZURE_ENDPOINT = 'https://api.cognitive.microsofttranslator.com/translate';

// Language code mapping
const LANGUAGE_CODES = {
  'Dutch': 'nl',
  'English': 'en',
  'Italian': 'it',
  'German': 'de',
  'French': 'fr',
  'Spanish': 'es'
};

/**
 * Main entry point: Performs Azure translation + LLM alignment + word-for-word in parallel
 *
 * @param {string} text - The text to translate
 * @param {string} sourceLang - Source language (e.g., 'Dutch')
 * @param {string} targetLang - Target language (e.g., 'English')
 * @returns {Promise<Object>} - Combined result with both translations
 */
async function translateDual(text, sourceLang = 'Dutch', targetLang = 'English') {
  if (!text || text.trim().length === 0) {
    throw new Error('No text provided for translation');
  }

  try {
    // Step 1: Get Azure thought-for-thought translation first
    const azureResult = await translateAzure(text, sourceLang, targetLang);

    // Step 2: Now perform LLM alignment and word-for-word in parallel
    // We need the Azure translation before we can align it
    const [alignmentResult, wordForWordResult] = await Promise.allSettled([
      alignWithLLM(text, azureResult.translated, sourceLang, targetLang),
      translateGroqWordForWord(text, sourceLang, targetLang)
    ]);

    // Build response
    const response = {
      original: text,
      thoughtForThought: null,
      wordForWord: null,
      errors: []
    };

    // Always include Azure translation (we got it successfully)
    response.thoughtForThought = {
      translated: azureResult.translated,
      alignments: alignmentResult.status === 'fulfilled' ? alignmentResult.value : {}
    };

    if (alignmentResult.status === 'rejected') {
      console.error('LLM alignment failed:', alignmentResult.reason);
      response.errors.push({ service: 'LLM Alignment', error: alignmentResult.reason.message });
    }

    if (wordForWordResult.status === 'fulfilled') {
      response.wordForWord = wordForWordResult.value;
    } else {
      console.error('Groq word-for-word translation failed:', wordForWordResult.reason);
      response.errors.push({ service: 'Groq Word-for-Word', error: wordForWordResult.reason.message });
    }

    return response;
  } catch (error) {
    console.error('Translation error:', error);
    throw error;
  }
}

/**
 * Translates text using Azure Translator API
 *
 * @param {string} text - Text to translate
 * @param {string} sourceLang - Source language
 * @param {string} targetLang - Target language
 * @returns {Promise<Object>} - { translated }
 */
async function translateAzure(text, sourceLang, targetLang) {
  const sourceCode = LANGUAGE_CODES[sourceLang] || 'nl';
  const targetCode = LANGUAGE_CODES[targetLang] || 'en';

  const url = `${AZURE_ENDPOINT}?api-version=3.0&from=${sourceCode}&to=${targetCode}`;

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Ocp-Apim-Subscription-Key': AZURE_API_KEY,
        'Ocp-Apim-Subscription-Region': AZURE_REGION,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-ClientTraceId': generateGuid()
      },
      body: JSON.stringify([{ text }])
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Azure API error: ${response.status} ${response.statusText} - ${errorText}`);
    }

    const data = await response.json();

    if (!data || !data[0] || !data[0].translations || !data[0].translations[0]) {
      throw new Error('Invalid response format from Azure API');
    }

    const translation = data[0].translations[0];

    return {
      translated: translation.text
    };
  } catch (error) {
    throw new Error(`Azure translation error: ${error.message}`);
  }
}

/**
 * Aligns original text with its thought-for-thought translation using LLM
 *
 * @param {string} originalText - Original source text
 * @param {string} translatedText - Thought-for-thought translation
 * @param {string} sourceLang - Source language
 * @param {string} targetLang - Target language
 * @returns {Promise<Object>} - Alignment object mapping original words to translation
 */
async function alignWithLLM(originalText, translatedText, sourceLang, targetLang) {
  // Build system prompt from template (loaded from thoughtForThoughtAlignment.js)
  const systemPrompt = TFT_SYSTEM_PROMPT_TEMPLATE
    .replace(/{SOURCE_LANGUAGE}/g, sourceLang)
    .replace(/{TARGET_LANGUAGE}/g, targetLang);

  // Build user message from template
  const userMessage = TFT_USER_MESSAGE_TEMPLATE
    .replace(/{SOURCE_LANGUAGE}/g, sourceLang)
    .replace(/{TARGET_LANGUAGE}/g, targetLang)
    .replace(/{ORIGINAL_TEXT}/g, originalText)
    .replace(/{TRANSLATED_TEXT}/g, translatedText);

  try {
    // Call Groq API using fetch (browser-compatible)
    const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${GROQ_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: "openai/gpt-oss-120b",
        messages: [
          {
            role: "system",
            content: systemPrompt
          },
          {
            role: "user",
            content: userMessage
          }
        ],
        temperature: 0.1,
        max_completion_tokens: 2000,
        top_p: 1,
        reasoning_effort: "low",
        stream: false,
        stop: null
      })
    });

    if (!response.ok) {
      throw new Error(`Groq API error: ${response.status} ${response.statusText}`);
    }

    const data = await response.json();
    const responseContent = data.choices[0]?.message?.content;

    if (!responseContent) {
      throw new Error('Empty response from Groq API');
    }

    console.log('LLM alignment response content:', responseContent);

    // Parse the JSON response
    const result = JSON.parse(responseContent.trim());

    // Validate response structure
    if (!result.alignments || typeof result.alignments !== 'object') {
      throw new Error('Invalid response format: expected {alignments: {}}');
    }

    return result.alignments;
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error(`Failed to parse LLM alignment response as JSON: ${error.message}`);
    }
    throw new Error(`LLM alignment error: ${error.message}`);
  }
}

/**
 * Translates text using Groq LLM for word-for-word translation with alignments
 *
 * @param {string} text - Text to translate
 * @param {string} sourceLang - Source language
 * @param {string} targetLang - Target language
 * @returns {Promise<Object>} - { wordForWord, alignments }
 */
async function translateGroqWordForWord(text, sourceLang, targetLang) {
  // Build system prompt from template (loaded from wordForWordTranslationAlignment.js)
  const systemPrompt = WFW_SYSTEM_PROMPT_TEMPLATE
    .replace(/{SOURCE_LANGUAGE}/g, sourceLang)
    .replace(/{TARGET_LANGUAGE}/g, targetLang);

  // Build user message from template
  const userMessage = WFW_USER_MESSAGE_TEMPLATE
    .replace(/{SOURCE_LANGUAGE}/g, sourceLang)
    .replace(/{TARGET_LANGUAGE}/g, targetLang)
    .replace(/{TEXT_TO_TRANSLATE}/g, text);

  try {
    // Call Groq API using fetch (browser-compatible)
    const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${GROQ_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: "openai/gpt-oss-120b",
        messages: [
          {
            role: "system",
            content: systemPrompt
          },
          {
            role: "user",
            content: userMessage
          }
        ],
        temperature: 0.1,
        max_completion_tokens: 2000,
        top_p: 1,
        reasoning_effort: "low",
        stream: false,
        stop: null
      })
    });

    if (!response.ok) {
      throw new Error(`Groq API error: ${response.status} ${response.statusText}`);
    }

    const data = await response.json();
    const responseContent = data.choices[0]?.message?.content;

    if (!responseContent) {
      throw new Error('Empty response from Groq API');
    }

    console.log('Groq word-for-word response content:', responseContent);

    // Parse the JSON response
    const result = JSON.parse(responseContent.trim());

    // Validate response structure
    if (!result.word_for_word) {
      throw new Error('Invalid response format: expected {word_for_word, alignments}');
    }

    if (!result.alignments) {
      console.warn('No alignments provided in word-for-word response');
    }

    return {
      wordForWord: result.word_for_word,
      alignments: result.alignments || {}
    };
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error(`Failed to parse Groq response as JSON: ${error.message}`);
    }
    throw new Error(`Groq translation error: ${error.message}`);
  }
}

/**
 * Generates a GUID for X-ClientTraceId header
 * Required by Azure Translator API for request tracking
 *
 * @returns {string} - UUID v4 format
 */
function generateGuid() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
    const r = Math.random() * 16 | 0;
    const v = c === 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
}
