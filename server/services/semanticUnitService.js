/**
 * Semantic Unit Translation Service
 * Implements literal, order-preserving translation methodology
 */

const Groq = require('groq-sdk');
const fs = require('fs');
const path = require('path');

const groq = new Groq({
  apiKey: process.env.GROQ_API_KEY
});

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
 * @returns {Promise<{original: string[], translation: string[]}>}
 */
async function translate(text, sourceLang = 'Dutch', targetLang = 'English') {
  if (!text || typeof text !== 'string' || text.trim().length === 0) {
    throw new Error('No valid text provided');
  }

  // Build prompt from template - send raw text to LLM
  const prompt = PROMPT_TEMPLATE
    .replace(/{SOURCE_LANGUAGE}/g, sourceLang)
    .replace(/{TARGET_LANGUAGE}/g, targetLang)
    .replace(/{TEXT_TO_TRANSLATE}/g, text.trim());

  try {
    // Call Groq API
    const chatCompletion = await groq.chat.completions.create({
      messages: [
        {
          role: 'user',
          content: prompt
        }
      ],
      model: 'llama-3.1-8b-instant',
      temperature: 0.3,
      max_tokens: 1024,
      top_p: 1,
      stream: false,
      stop: null
    });

    const responseContent = chatCompletion.choices[0]?.message?.content;

    if (!responseContent) {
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
