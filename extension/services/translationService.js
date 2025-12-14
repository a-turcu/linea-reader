/**
 * Translation Service for Chrome Extension
 * Adapted from server/services/groqTranslationService.js for browser use
 *
 * Note: PROMPT_TEMPLATE is loaded from prompts/interlinearTranslationPrompt.js
 * via manifest.json content_scripts
 */

// Embedded API key (development only - not secure for production)
const GROQ_API_KEY = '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';

// Tokenizer function (embedded from utils/tokenizer.js)
function tokenize(sentence) {
  if (!sentence || typeof sentence !== 'string') {
    return [];
  }
  const tokens = sentence.match(/\b[\w']+\b/g) || [];
  return tokens;
}

/**
 * Translates text using Groq API
 *
 * @param {string} text - The text to translate
 * @param {string} sourceLang - Source language (e.g., 'Dutch')
 * @param {string} targetLang - Target language (e.g., 'English')
 * @returns {Promise<{original: string[], translation: string[]}>} - Arrays of aligned words
 */
async function translate(text, sourceLang = 'Dutch', targetLang = 'English') {
  // Tokenize the input text
  const tokens = tokenize(text);

  if (tokens.length === 0) {
    throw new Error('No valid tokens found in input text');
  }

  // Build prompt from template
  const prompt = PROMPT_TEMPLATE
    .replace(/{SOURCE_LANGUAGE}/g, sourceLang)
    .replace(/{TARGET_LANGUAGE}/g, targetLang)
    .replace(/{TOKENS_TO_TRANSLATE}/g, JSON.stringify(tokens));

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
            role: "user",
            content: prompt
          }
        ],
        temperature: 0.1,
        max_completion_tokens: 1024,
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

    // Parse the JSON response (dictionary format)
    const translationMap = JSON.parse(responseContent.trim());

    // Validate response structure (should be an object/dictionary)
    if (typeof translationMap !== 'object' || Array.isArray(translationMap)) {
      throw new Error('Invalid response format: expected dictionary/object');
    }

    // Convert dictionary to arrays while preserving ORIGINAL token order
    const original = [];
    const translation = [];

    // Iterate through original tokens in their original order
    for (const token of tokens) {
      if (translationMap.hasOwnProperty(token)) {
        original.push(token);
        translation.push(translationMap[token]);
      } else {
        // Token not found in translation map - use token as fallback
        console.warn(`Token "${token}" not found in translation map, using original`);
        original.push(token);
        translation.push(token);
      }
    }

    // Validate we got translations
    if (original.length === 0) {
      throw new Error('No translations found in response');
    }

    return { original, translation };
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error(`Failed to parse Groq response as JSON: ${error.message}`);
    }
    throw new Error(`Translation error: ${error.message}`);
  }
}
