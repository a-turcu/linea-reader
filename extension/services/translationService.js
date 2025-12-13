/**
 * Translation Service for Chrome Extension
 * Adapted from server/services/groqTranslationService.js for browser use
 */

// Embedded API key (development only - not secure for production)
const GROQ_API_KEY = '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';

// Tokenizer function (embedded from utils/tokenizer.js)
function tokenize(sentence) {
  if (!sentence || typeof sentence !== 'string') {
    return [];
  }
  const tokens = sentence.match(/\b[\w']+\b/g) || [];
  return tokens;
}

// Embedded prompt template (from prompts/token_translation.txt)
const PROMPT_TEMPLATE = `You are a word-by-word translation assistant. Your task is to translate individual words from {SOURCE_LANGUAGE} to {TARGET_LANGUAGE} for language learners.

IMPORTANT: You will receive words that have already been tokenized (punctuation removed). Translate each word individually.

RULES:
1. Provide one translation per word
2. Translations should reflect the most common meaning of each word
3. Keep translations concise (1-3 words per token)
4. If a word has multiple meanings, provide the most general/common one
5. Preserve the order of the input tokens

OUTPUT FORMAT (JSON):
Return a JSON object with the following structure:

{
  "original": ["word1", "word2", "word3"],
  "translation": ["trans1", "trans2", "trans3"]
}

Where:
- "original": the same array of tokens you received
- "translation": array of corresponding translations (same length as original)

EXAMPLES:

Example 1:
Input tokens: ["Ik", "wil", "een", "boterham", "eten"]
Output:
{
  "original": ["Ik", "wil", "een", "boterham", "eten"],
  "translation": ["I", "want", "a", "sandwich", "eat"]
}

Example 2:
Input tokens: ["Het", "is", "vandaag", "mooi", "weer"]
Output:
{
  "original": ["Het", "is", "vandaag", "mooi", "weer"],
  "translation": ["It", "is", "today", "nice", "weather"]
}

Example 3:
Input tokens: ["Ik", "heb", "geen", "idee"]
Output:
{
  "original": ["Ik", "heb", "geen", "idee"],
  "translation": ["I", "have", "no", "idea"]
}

Now translate the following tokens:
{TOKENS_TO_TRANSLATE}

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
