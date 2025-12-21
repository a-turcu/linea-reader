/**
 * Two-Step Translation Service
 *
 * Uses Groq's GPT-OSS 120B model with a two-step approach:
 * 1. First translates naturally for best quality
 * 2. Then aligns and groups words by semantic meaning
 *
 * This eliminates the need for pre-tokenization and allows the LLM
 * to make intelligent decisions about word grouping and alignment.
 */

const fs = require("fs");
const path = require("path");

// Load system prompt template for two-step translation with alignment
const SYSTEM_PROMPT_TEMPLATE = fs.readFileSync(
  path.join(__dirname, "../../prompts/two_step_system_prompt.txt"),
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

  // Build system prompt from template
  const systemPrompt = SYSTEM_PROMPT_TEMPLATE
    .replace(/{SOURCE_LANGUAGE}/g, sourceLang)
    .replace(/{TARGET_LANGUAGE}/g, targetLang);

  // Build user message with just the text to translate
  const userMessage = `Translate the following ${sourceLang} text to ${targetLang}:\n\n${text}`;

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
            role: "system",
            content: systemPrompt
          },
          {
            role: "user",
            content: userMessage
          }
        ],
        temperature: 0.1,
        max_completion_tokens: 4000,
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

    // Debug logging
    console.log('Raw API response:', JSON.stringify(data, null, 2));

    const responseContent = data.choices[0]?.message?.content;

    if (!responseContent) {
      console.error('Full response data:', data);
      throw new Error('Empty response from Groq API');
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
      throw new Error(`Failed to parse Groq response as JSON: ${error.message}`);
    }
    throw new Error(`Groq API error: ${error.message}`);
  }
}

module.exports = {
  translate
};
