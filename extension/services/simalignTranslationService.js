/**
 * SimAlign Translation Service
 * Uses Azure for thought-for-thought translation (no alignment)
 * Uses Groq LLM for word-for-word translation (no alignment)
 * Uses SimAlign API for alignments on both translations
 */

// API keys (development only - not secure for production)
const SIMALIGN_GROQ_API_KEY = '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';
const SIMALIGN_AZURE_API_KEY = '1e1i2K5KBOyePfykOcCDqwHqPTEAN7QkWLKb6HXyaARKDGFMdEFqJQQJ99BLAC5RqLJXJ3w3AAAAACOG48Gc';
const SIMALIGN_AZURE_REGION = 'westeurope';

// Azure endpoint
const SIMALIGN_AZURE_ENDPOINT = 'https://api.cognitive.microsofttranslator.com/translate';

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
 * Translate using Azure API (translation only, no alignment)
 *
 * @param {string} text - Text to translate
 * @param {string} sourceLang - Source language
 * @param {string} targetLang - Target language
 * @returns {Promise<Object>} - { translated: string }
 */
async function translateAzureNoAlignment(text, sourceLang, targetLang) {
  const sourceCode = SIMALIGN_LANGUAGE_CODES[sourceLang] || 'nl';
  const targetCode = SIMALIGN_LANGUAGE_CODES[targetLang] || 'en';

  // Note: includeAlignment=false - we use simalign for alignments
  const url = `${SIMALIGN_AZURE_ENDPOINT}?api-version=3.0&from=${sourceCode}&to=${targetCode}`;

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Ocp-Apim-Subscription-Key': SIMALIGN_AZURE_API_KEY,
        'Ocp-Apim-Subscription-Region': SIMALIGN_AZURE_REGION,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-ClientTraceId': generateSimAlignGuid()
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

    return {
      translated: data[0].translations[0].text
    };
  } catch (error) {
    throw new Error(`Azure translation error: ${error.message}`);
  }
}

/**
 * Translate using Groq LLM for word-for-word (translation only, no alignment)
 *
 * @param {string} text - Text to translate
 * @param {string} sourceLang - Source language
 * @param {string} targetLang - Target language
 * @returns {Promise<Object>} - { wordForWord: string }
 */
async function translateGroqWordOnly(text, sourceLang, targetLang) {
  // Build prompts from word-only template
  const systemPrompt = WORD_ONLY_SYSTEM_PROMPT;

  const userMessage = WORD_ONLY_USER_TEMPLATE
    .replace(/{SOURCE_LANGUAGE}/g, sourceLang)
    .replace(/{TARGET_LANGUAGE}/g, targetLang)
    .replace(/{TEXT_TO_TRANSLATE}/g, text);

  try {
    const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${SIMALIGN_GROQ_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: "openai/gpt-oss-120b",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userMessage }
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

    console.log('Groq word-only response:', responseContent);

    // Parse JSON response
    const result = JSON.parse(responseContent.trim());

    if (!result.word_for_word) {
      throw new Error('Invalid response format: expected { word_for_word }');
    }

    return {
      wordForWord: result.word_for_word
    };
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error(`Failed to parse Groq response as JSON: ${error.message}`);
    }
    throw new Error(`Groq translation error: ${error.message}`);
  }
}

/**
 * Generate GUID for Azure API tracking
 */
function generateSimAlignGuid() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
    const r = Math.random() * 16 | 0;
    const v = c === 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
}
