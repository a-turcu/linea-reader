/**
 * Two-Step Translation Service
 *
 * Uses Groq's Llama 3.1 8B model with a two-step approach:
 * 1. First translates naturally for best quality
 * 2. Then aligns and groups words by semantic meaning
 *
 * This eliminates the need for pre-tokenization and allows the LLM
 * to make intelligent decisions about word grouping and alignment.
 */

const Groq = require("groq-sdk");
const fs = require("fs");
const path = require("path");

// Load prompt template for two-step translation with alignment
const PROMPT_TEMPLATE = fs.readFileSync(
  path.join(__dirname, "../../prompts/two_step_translation_alignment.txt"),
  "utf-8"
);

/**
 * Translates text using a two-step approach: translate then align
 *
 * @param {string} text - The text to translate (full sentence, not tokenized)
 * @param {string} sourceLang - Source language (e.g., 'Dutch')
 * @param {string} targetLang - Target language (e.g., 'English')
 * @param {string} apiKey - Groq API key
 * @returns {Promise<{fullTranslation: string, alignments: Object}>}
 */
async function translate(text, sourceLang = 'Dutch', targetLang = 'English', apiKey) {
  if (!apiKey) {
    throw new Error('Groq API key is required');
  }

  if (!text || text.trim().length === 0) {
    throw new Error('No text provided for translation');
  }

  const groq = new Groq({ apiKey });

  // Build prompt from template (no tokenization needed)
  const prompt = PROMPT_TEMPLATE
    .replace(/{SOURCE_LANGUAGE}/g, sourceLang)
    .replace(/{TARGET_LANGUAGE}/g, targetLang)
    .replace(/{TEXT_TO_TRANSLATE}/g, text);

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
      max_tokens: 2048, // Higher limit to accommodate alignment arrays
    });

    const responseContent = completion.choices[0]?.message?.content;

    if (!responseContent) {
      throw new Error('Empty response from Groq API');
    }

    // Parse the JSON response
    const result = JSON.parse(responseContent.trim());

    // Validate response structure
    if (!result.full_translation || !result.alignments || typeof result.alignments !== 'object') {
      throw new Error('Invalid response format: expected {full_translation, alignments{}}');
    }

    // Validate that alignments is not an array
    if (Array.isArray(result.alignments)) {
      throw new Error('Invalid response format: alignments should be an object/dictionary, not an array');
    }

    // Validate we got at least some alignments
    const alignmentKeys = Object.keys(result.alignments);
    if (alignmentKeys.length === 0) {
      throw new Error('No word alignments found in response');
    }

    return {
      fullTranslation: result.full_translation,
      alignments: result.alignments
    };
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
