/**
 * Translation Service for Chrome Extension
 * Adapted from server/services/groqTranslationService.js for browser use
 */

// Embedded API key (development only - not secure for production)
const GROQ_API_KEY = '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';

// Embedded prompt template (from prompts/interlinear_translation.txt)
const PROMPT_TEMPLATE = `You are an interlinear translation assistant. Your task is to translate text from {SOURCE_LANGUAGE} to {TARGET_LANGUAGE} in a way that helps language learners understand word-by-word correspondence.

RULES:
1. Translate each word while maintaining contextual meaning
2. Keep the same word order as the original text
3. Use the same number of words as the original when possible
4. For multi-word expressions or idioms, group them with "+" symbols
5. If word order must change for natural translation, still align words in the original text order
6. Provide translations that match the in-context meaning, not just dictionary definitions

OUTPUT FORMAT (JSON):
Return a JSON object with the following structure:

{
  "original": ["word1", "word2", "word3"],
  "translation": ["trans1", "trans2", "trans3"]
}

Where:
- "original": array of words/phrases from the source text (use "+" to join multi-word units)
- "translation": array of corresponding translations (use "+" to join multi-word units)

EXAMPLES:

Example 1 - Simple sentence:
Input: "Ik heb geen idee" (Dutch to English)
Output:
{
  "original": ["Ik", "heb", "geen", "idee"],
  "translation": ["I", "have", "no", "idea"]
}

Example 2 - Idiom:
Input: "Dat is het eiereten niet" (Dutch to English)
Output:
{
  "original": ["Dat", "is", "het+eiereten+niet"],
  "translation": ["That", "is", "not+easy"]
}

Example 3 - Changed order and one-to-many translation (Dutch to English)
Input: "Ik ga zondagmiddag uit"
Output:
{
  "original": ["Ik", "ga", "zondagmiddag", "uit"],
  "translation": ["I", "go", "Sunday+afternoon", "out"]
}

Now translate the following text:
"{TEXT_TO_TRANSLATE}"

Respond ONLY with the JSON object, no additional text.`;

/**
 * Translates text using Groq API
 *
 * @param {string} text - The text to translate
 * @param {string} sourceLang - Source language (e.g., 'Dutch')
 * @param {string} targetLang - Target language (e.g., 'English')
 * @returns {Promise<{original: string[], translation: string[]}>} - Arrays of aligned words
 */
async function translate(text, sourceLang = 'Dutch', targetLang = 'English') {
  // Build prompt from template
  const prompt = PROMPT_TEMPLATE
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
        model: "llama-3.1-8b-instant",
        messages: [
          {
            role: "user",
            content: prompt
          }
        ],
        temperature: 0.3,
        max_tokens: 1024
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

    // Parse the JSON response
    const result = JSON.parse(responseContent.trim());

    // Validate response structure
    if (!result.original || !result.translation) {
      throw new Error('Invalid response format: missing original or translation arrays');
    }

    if (!Array.isArray(result.original) || !Array.isArray(result.translation)) {
      throw new Error('Invalid response format: original and translation must be arrays');
    }

    return result;
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error(`Failed to parse Groq response as JSON: ${error.message}`);
    }
    throw new Error(`Translation error: ${error.message}`);
  }
}
