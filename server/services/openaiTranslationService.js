/**
 * OpenAI Translation Service
 *
 * Uses OpenAI's GPT-5 Nano model with a two-step approach:
 * 1. First translates naturally for best quality
 * 2. Then aligns and groups words by semantic meaning
 *
 * This eliminates the need for pre-tokenization and allows the LLM
 * to make intelligent decisions about word grouping and alignment.
 */

const fs = require("fs");
const path = require("path");
const OpenAI = require("openai");

// Load prompt template for two-step translation with alignment
const PROMPT_TEMPLATE = fs.readFileSync(
  path.join(__dirname, "../../prompts/two_step_no_examples.txt"),
  "utf-8"
);

/**
 * Translates text using OpenAI's GPT-5 Nano model with a two-step approach: translate then align
 *
 * @param {string} text - The text to translate (full sentence, not tokenized)
 * @param {string} sourceLang - Source language (e.g., 'Dutch')
 * @param {string} targetLang - Target language (e.g., 'English')
 * @param {string} apiKey - OpenAI API key
 * @returns {Promise<{fullTranslation: string, alignments: Object}>}
 */
async function translate(text, sourceLang = 'Dutch', targetLang = 'English', apiKey) {
  if (!apiKey) {
    throw new Error('OpenAI API key is required');
  }

  if (!text || text.trim().length === 0) {
    throw new Error('No text provided for translation');
  }

  // Initialize OpenAI client
  const openai = new OpenAI({
    apiKey: apiKey
  });

  // Build prompt from template (no tokenization needed)
  const prompt = PROMPT_TEMPLATE
    .replace(/{SOURCE_LANGUAGE}/g, sourceLang)
    .replace(/{TARGET_LANGUAGE}/g, targetLang)
    .replace(/{TEXT_TO_TRANSLATE}/g, text);

  try {
    // Call OpenAI API using the GPT-5 Nano model
    const response = await openai.chat.completions.create({
      model: "gpt-5-nano-2025-08-07",
      messages: [
        {
          role: "user",
          content: prompt
        }
      ],
      temperature: 0.1,
      max_tokens: 2048,
      top_p: 1
    });

    // Debug logging
    console.log('Raw OpenAI API response:', JSON.stringify(response, null, 2));

    const responseContent = response.choices[0]?.message?.content;

    if (!responseContent) {
      console.error('Full response data:', response);
      throw new Error('Empty response from OpenAI API');
    }

    console.log('Response content:', responseContent);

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

    const finalResult = {
      fullTranslation: result.full_translation,
      alignments: result.alignments
    };

    console.log('Final processed result:', finalResult);

    return finalResult;
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error(`Failed to parse OpenAI response as JSON: ${error.message}`);
    }
    throw new Error(`OpenAI API error: ${error.message}`);
  }
}

module.exports = {
  translate
};
