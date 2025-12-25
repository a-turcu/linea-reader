/**
 * Alignment Service
 *
 * Aligns an original sentence with its thought-for-thought translation
 * using LLM to identify word-level correspondences.
 *
 * Unlike translation services, this takes BOTH the original and translation as input
 * and returns only the alignment mappings.
 */

const Groq = require("groq-sdk");
const {
  TFT_SYSTEM_PROMPT_TEMPLATE,
  TFT_USER_MESSAGE_TEMPLATE
} = require("../../extension/prompts/thoughtForThoughtAlignment");

/**
 * Aligns original text with its thought-for-thought translation
 *
 * @param {string} originalText - The original source language text
 * @param {string} translatedText - The thought-for-thought translation
 * @param {string} sourceLang - Source language (e.g., 'Dutch')
 * @param {string} targetLang - Target language (e.g., 'English')
 * @param {string} apiKey - Groq API key
 * @returns {Promise<{alignments: Object}>}
 */
async function align(originalText, translatedText, sourceLang = 'Dutch', targetLang = 'English', apiKey) {
  if (!apiKey) {
    throw new Error('Groq API key is required');
  }

  if (!originalText || originalText.trim().length === 0) {
    throw new Error('No original text provided');
  }

  if (!translatedText || translatedText.trim().length === 0) {
    throw new Error('No translated text provided');
  }

  // Initialize Groq client
  const groq = new Groq({
    apiKey: apiKey
  });

  // Build system prompt
  const systemPrompt = TFT_SYSTEM_PROMPT_TEMPLATE
    .replace(/{SOURCE_LANGUAGE}/g, sourceLang)
    .replace(/{TARGET_LANGUAGE}/g, targetLang);

  // Build user message
  const userMessage = TFT_USER_MESSAGE_TEMPLATE
    .replace(/{SOURCE_LANGUAGE}/g, sourceLang)
    .replace(/{TARGET_LANGUAGE}/g, targetLang)
    .replace(/{ORIGINAL_TEXT}/g, originalText)
    .replace(/{TRANSLATED_TEXT}/g, translatedText);

  try {
    // Call Groq API
    const response = await groq.chat.completions.create({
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
      max_tokens: 2048,
      top_p: 1
    });

    // Debug logging
    console.log('Raw Groq API response:', JSON.stringify(response, null, 2));

    const responseContent = response.choices[0]?.message?.content;

    if (!responseContent) {
      console.error('Full response data:', response);
      throw new Error('Empty response from Groq API');
    }

    console.log('Response content:', responseContent);

    // Parse the JSON response
    const result = JSON.parse(responseContent.trim());

    // Validate response structure
    if (!result.alignments || typeof result.alignments !== 'object') {
      throw new Error('Invalid response format: expected {alignments: {}}');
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
      alignments: result.alignments
    };

    console.log('Final processed result:', finalResult);

    return finalResult;
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error(`Failed to parse Groq response as JSON: ${error.message}`);
    }
    throw new Error(`Groq API error: ${error.message}`);
  }
}

module.exports = {
  align
};
