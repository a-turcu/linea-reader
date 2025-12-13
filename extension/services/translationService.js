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

// Embedded prompt template (aligned dictionary format)
const PROMPT_TEMPLATE = `You are a word-by-word translation assistant for language learners. Your task is to create an interlinear translation mapping from {SOURCE_LANGUAGE} to {TARGET_LANGUAGE}.

IMPORTANT: You will receive words that have already been tokenized (punctuation removed). Each source word should be mapped to its translation, which can be one or more words.

RULES:
1. Provide one translation per source word
2. Translations can be multi-word phrases if needed (e.g., "slapen" → "to sleep")
3. Maintain the ORIGINAL word order - do NOT reorder to match {TARGET_LANGUAGE} grammar
4. Translations should reflect the meaning of each individual word in context
5. Keep translations concise but complete (1-5 words per source word)
6. If a word has multiple meanings, use the most appropriate one for reading comprehension

OUTPUT FORMAT (JSON):
Return a JSON object where each key is a source word and each value is its translation.

CRITICAL: The order of keys in the JSON object MUST preserve the original input order.

{
  "word1": "translation1",
  "word2": "translation2 phrase",
  "word3": "translation3"
}

EXAMPLES:

Example 1:
Input tokens: ["Ik", "wil", "een", "boterham", "eten"]
Output:
{
  "Ik": "I",
  "wil": "want",
  "een": "a",
  "boterham": "sandwich",
  "eten": "to eat"
}

Example 2:
Input tokens: ["Het", "is", "vandaag", "mooi", "weer"]
Output:
{
  "Het": "It",
  "is": "is",
  "vandaag": "today",
  "mooi": "nice",
  "weer": "weather"
}

Example 3:
Input tokens: ["Ik", "heb", "geen", "idee"]
Output:
{
  "Ik": "I",
  "heb": "have",
  "geen": "no",
  "idee": "idea"
}

Example 4 (multi-word translations):
Input tokens: ["Ze", "wilde", "gaan", "slapen"]
Output:
{
  "Ze": "She",
  "wilde": "wanted",
  "gaan": "to go",
  "slapen": "to sleep"
}

Example 5 (compound verb):
Input tokens: ["Ik", "kom", "morgen", "terug"]
Output:
{
  "Ik": "I",
  "kom": "come",
  "morgen": "tomorrow",
  "terug": "back"
}

Now translate the following tokens:
{TOKENS_TO_TRANSLATE}

REMINDER: Preserve the exact order of the input tokens in your JSON output. Do NOT reorder words to match English grammar.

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
    throw new Error(`Translation error: ${error.message}`);
  }
}
