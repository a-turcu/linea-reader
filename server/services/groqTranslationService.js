/**
 * Groq Translation Service
 *
 * Uses Groq's Llama 3.1 8B model for interlinear translation with word-by-word alignment.
 * This service replaces Google Translate with an LLM-based approach that understands
 * linguistic structure and provides proper word alignment.
 */

const Groq = require("groq-sdk");
const fs = require("fs");
const path = require("path");
const { tokenize } = require("../utils/tokenizer");

// Load prompt template for token-based translation (aligned dictionary format)
const PROMPT_TEMPLATE = fs.readFileSync(
  path.join(__dirname, "../../prompts/token_translation_aligned.txt"),
  "utf-8"
);

/**
 * Translates text from source language to target language with word alignment
 *
 * @param {string} text - The text to translate
 * @param {string} sourceLang - Source language (e.g., 'Dutch')
 * @param {string} targetLang - Target language (e.g., 'English')
 * @param {string} apiKey - Groq API key
 * @returns {Promise<{original: string[], translation: string[]}>} - Arrays of aligned words
 */
async function translate(text, sourceLang = 'Dutch', targetLang = 'English', apiKey) {
  if (!apiKey) {
    throw new Error('Groq API key is required');
  }

  const groq = new Groq({ apiKey });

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
    const completion = await groq.chat.completions.create({
      model: "llama-3.1-8b-instant",
      messages: [
        {
          role: "user",
          content: prompt,
        },
      ],
      temperature: 0.3, // Lower temperature for more consistent translations
      max_tokens: 1024,
    });

    const responseContent = completion.choices[0]?.message?.content;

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
    throw new Error(`Groq API error: ${error.message}`);
  }
}

module.exports = {
  translate
};
