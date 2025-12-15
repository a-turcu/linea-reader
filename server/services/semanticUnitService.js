/**
 * Semantic Unit Translation Service
 * Implements literal, order-preserving translation methodology
 */

const fs = require('fs');
const path = require('path');

// Load prompt template
const PROMPT_TEMPLATE = fs.readFileSync(
  path.join(__dirname, '../../prompts/semantic_unit_translation.txt'),
  'utf8'
);

/**
 * Translates text using semantic unit methodology
 * LLM handles segmentation into semantic units
 *
 * @param {string} text - The text to translate
 * @param {string} sourceLang - Source language (e.g., 'Dutch')
 * @param {string} targetLang - Target language (e.g., 'English')
 * @param {string} apiKey - Groq API key
 * @returns {Promise<{original: string[], translation: string[]}>}
 */
async function translate(text, sourceLang = 'Dutch', targetLang = 'English', apiKey) {
  if (!apiKey) {
    throw new Error('Groq API key is required');
  }

  if (!text || typeof text !== 'string' || text.trim().length === 0) {
    throw new Error('No valid text provided');
  }

  // Build prompt from template - send raw text to LLM
  const prompt = PROMPT_TEMPLATE
    .replace(/{SOURCE_LANGUAGE}/g, sourceLang)
    .replace(/{TARGET_LANGUAGE}/g, targetLang)
    .replace(/{TEXT_TO_TRANSLATE}/g, text.trim());

  try {
    // Call Groq API using fetch (same as extension)
    const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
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
        max_completion_tokens: 2048,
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
      console.error('Full response data:', data);
      throw new Error('Empty response from Groq API');
    }

    // Parse the JSON response
    const translationMap = JSON.parse(responseContent.trim());

    // Validate response structure
    if (typeof translationMap !== 'object' || Array.isArray(translationMap)) {
      throw new Error('Invalid response format: expected dictionary/object');
    }

    // Convert dictionary to arrays preserving order
    // Keys are semantic units (could be single words or phrases)
    const original = Object.keys(translationMap);
    const translation = Object.values(translationMap);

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

module.exports = { translate };
