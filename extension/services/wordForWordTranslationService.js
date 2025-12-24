/**
 * Word-for-Word Translation Service with Alignments
 * Uses the new alignment-aware prompt to get both translation and word mappings
 *
 * Note: SYSTEM_PROMPT_TEMPLATE and USER_MESSAGE_TEMPLATE are loaded from
 * prompts/wordForWordTranslationAlignment.js via manifest.json content_scripts
 */

// Embedded API key (development only - not secure for production)
const GROQ_API_KEY = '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';

/**
 * Translates text using Groq API with word-for-word approach and alignments
 *
 * @param {string} text - The text to translate (full sentence)
 * @param {string} sourceLang - Source language (e.g., 'Dutch')
 * @param {string} targetLang - Target language (e.g., 'English')
 * @returns {Promise<{wordForWord: string, alignments: Object}>} - Translation with word alignments
 */
async function translateWordForWord(text, sourceLang = 'Dutch', targetLang = 'English') {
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

    console.log('Word-for-word response content:', responseContent);

    // Parse the JSON response
    const result = JSON.parse(responseContent.trim());

    // Validate response structure
    if (!result.word_for_word) {
      throw new Error('Invalid response format: expected {word_for_word, alignments}');
    }

    if (!result.alignments) {
      console.warn('No alignments provided, returning translation only');
    }

    console.log('Final processed result:', result);

    return {
      wordForWord: result.word_for_word,
      alignments: result.alignments || {}
    };
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error(`Failed to parse Groq response as JSON: ${error.message}`);
    }
    throw new Error(`Translation error: ${error.message}`);
  }
}
