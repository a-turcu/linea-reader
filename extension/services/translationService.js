/**
 * Translation Service for Chrome Extension
 * Adapted from server/services/twoStepTranslationService.js for browser use
 *
 * Uses two-step translation: translate naturally, then align words/phrases
 *
 * Note: SYSTEM_PROMPT_TEMPLATE and USER_MESSAGE_TEMPLATE are loaded from
 * prompts/twoStepTranslationPrompt.js via manifest.json content_scripts
 */

// Embedded API key (development only - not secure for production)
const GROQ_API_KEY = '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';

/**
 * Translates text using Groq API with two-step approach
 *
 * @param {string} text - The text to translate (full sentence)
 * @param {string} sourceLang - Source language (e.g., 'Dutch')
 * @param {string} targetLang - Target language (e.g., 'English')
 * @returns {Promise<{fullTranslation: string, alignments: Object}>} - Full translation and grouped alignments
 */
async function translate(text, sourceLang = 'Dutch', targetLang = 'English') {
  if (!text || text.trim().length === 0) {
    throw new Error('No text provided for translation');
  }

  // Build system prompt from template
  const systemPrompt = SYSTEM_PROMPT_TEMPLATE
    .replace(/{SOURCE_LANGUAGE}/g, sourceLang)
    .replace(/{TARGET_LANGUAGE}/g, targetLang);

  // Build user message from template
  const userMessage = USER_MESSAGE_TEMPLATE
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
        temperature: 0.01,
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
    const responseContent = data.choices[0]?.message?.content;

    if (!responseContent) {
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

    console.log('Final processed result:', result);

    return {
      fullTranslation: result.full_translation,
      alignments: result.alignments
    };
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error(`Failed to parse Groq response as JSON: ${error.message}`);
    }
    throw new Error(`Translation error: ${error.message}`);
  }
}
