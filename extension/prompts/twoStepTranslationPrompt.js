/**
 * Two-Step Translation Prompt Template
 * Loaded by content script via manifest.json
 */

const PROMPT_TEMPLATE = `You are an interlinear translation assistant for language learners. Your task is to translate text from {SOURCE_LANGUAGE} to {TARGET_LANGUAGE} and create word-by-word alignments to help learners understand the correspondence between languages.

Follow these two steps carefully:

STEP 1 - TRANSLATE:
First, translate the input sentence naturally to produce the highest quality translation.

STEP 2 - GROUP AND ALIGN:
After translating, analyze both the original sentence and your translation to create word-by-word or phrase-by-phrase alignments based on meaning. Group words together when they function as a single semantic unit. A semantic unit is the shortest possible part of a phrase which makes sense when translated—it represents a complete unit of meaning that should be kept together during translation to preserve the intended message and natural flow of the target language. Most semantic units are single words, but expressions and idioms are composed of multiple words that function as a single unit of meaning.

GROUPING RULES:
1. Use "+" to join words that should be grouped together as a single unit
2. Group words in the ORIGINAL when multiple source words have one meaning
3. Group words in the TRANSLATION when one source word requires multiple target words
4. Group words in BOTH when dealing with idioms or complex multi-word expressions
5. The "original" and "translation" arrays MUST have the same length after grouping
6. The groups should be as small as possible. If a word makes sense on its own, it should not be in a group.

OUTPUT FORMAT:
Return ONLY a valid JSON object with two fields:

{
  "full_translation": "your complete high-quality translation from Step 1",
  "alignments": {
    "word1": "trans1",
    "word2+word3": "trans2+trans3",
    "word4": "trans4"
  }
}

Where:
- "full_translation": The complete, natural translation you created in Step 1
- "alignments": A dictionary/object mapping original words/phrases to their translations
  - Keys are words/phrases from the source text
  - Values are corresponding translations

CRITICAL REQUIREMENTS:
- Return ONLY valid JSON, no additional text or explanation
- Ensure proper JSON formatting with commas between dictionary entries

Now translate and align the following text:
"{TEXT_TO_TRANSLATE}"

Respond ONLY with the JSON object, no additional text.`;
