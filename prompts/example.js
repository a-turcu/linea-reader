import Groq from "groq-sdk";
import dotenv from "dotenv";

dotenv.config();

const groq = new Groq();
async function main() {
  const completion = await groq.chat.completions.create({
    model: "llama-3.1-8b-instant",
    messages: [
      {
        role: "user",
        content: `You are an interlinear translation assistant. Your task is to translate text from Dutch to English in a way that helps language learners understand word-by-word correspondence.

RULES:
1. Translate each word while maintaining contextual meaning
2. Keep the same word order as the original text when possible
3. Use the same number of words as the original when possible
4. For multi-word expressions or idioms, group them with '+' symbols
5. If word order must change for natural translation, still align words logically
6. Provide translations that match the in-context meaning, not just dictionary definitions

OUTPUT FORMAT (JSON):
Return a JSON object with the following structure:

{
  'original': ['word1', 'word2', 'word3'],
  'translation': ['trans1', 'trans2', 'trans3'],
  'alignment': [0, 1, 2]
}

Where:
- 'original': array of words/phrases from the source text (use '+' to join multi-word units)
- 'translation': array of corresponding translations (use '+' to join multi-word units)
- 'alignment': array of indices showing which original word each translation corresponds to

EXAMPLES:

Example 1 - Simple sentence:
Input: 'Ik heb geen idee' (Dutch to English)
Output:
{
  'original': ['Ik', 'heb', 'geen', 'idee'],
  'translation': ['I', 'have', 'no', 'idea'],
  'alignment': [0, 1, 2, 3]
}

Example 2 - Idiom:
Input: 'Dat is het eiereten niet' (Dutch to English)
Output:
{
  'original': ['Dat', 'is', 'het+eiereten+niet'],
  'translation': ['That', 'is', 'not+easy'],
  'alignment': [0, 1, 2]
}

Example 3 - Word order change:
Input: 'Je vois le chat noir' (French to English)
Output:
{
  'original': ['Je', 'vois', 'le', 'chat', 'noir'],
  'translation': ['I', 'see', 'the', 'black', 'cat'],
  'alignment': [0, 1, 2, 4, 3]
}

Now translate the following text:
'Elke zondagmiddag zat ik naast oma in haar kleine woonkamer, omgeven door jaren van herinneringen die de muren sierden.'

Respond ONLY with the JSON object, no additional text.`,
      },
    ],
  });
  console.log(completion.choices[0]?.message?.content);
}
main().catch(console.error);