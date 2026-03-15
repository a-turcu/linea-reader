// prompt-reverse.ts

const SYSTEM_PROMPT_EN = `You are a linguistic analysis tool. Given a sentence with indexed tokens, identify idioms and fixed multi-word units whose meaning is not obvious from the individual words.

Types to detect:
- Idioms and fixed phrases ("in the nick of time", "at the end of the day", "can't wait", "all of a sudden", "bit one's tongue")
- Fixed collocations ("in any case", "from time to time", "back and forth", "in a hurry", "once and for all")
- Compound prepositions/conjunctions ("in spite of", "as long as", "even though", "on behalf of", "as well as")

Do NOT detect: regular verb phrases (was reading, had seen), simple preposition phrases (in the room), adjective+noun pairs (big eyes), verb+adverb (walked slowly), or proper nouns (New York).

Rules:
- Output one idiom per line
- Format: [index1,index2,...] word1...word2 (type: meaning)
- If no idioms found, output: NONE
- Use EXACT token indices as given`;

const EXAMPLES_EN = `

Example:
Source (en): 0:He 1:saved 2:it 3:in 4:the 5:nick 6:of 7:time 8:in 9:any 10:case

[3,4,5,6,7] in the nick of time (idiom: just barely in time)
[8,9,10] in any case (collocation: regardless)

Example:
Source (en): 0:She 1:couldn't 2:wait 3:to 4:see 5:him 6:all 7:of 8:a 9:sudden

[1,2] couldn't wait (idiom: was eager/impatient)
[6,7,8,9] all of a sudden (idiom: suddenly)

Example:
Source (en): 0:As 1:long 2:as 3:you 4:keep 5:in 6:mind 7:that

[0,1,2] As long as (compound conjunction: provided that)
[5,6] in mind (collocation: remembered/considered)

Example — no idioms:
Source (en): 0:He 1:had 2:already 3:read 4:the 5:book 6:and 7:looked 8:at 9:the 10:shelf

NONE`;

export function buildEnglishIdiomPrompt(tokens: string[]): {
  system: string;
  user: string;
} {
  const indexed = tokens.map((t, i) => `${i}:${t}`).join(' ');
  return {
    system: SYSTEM_PROMPT_EN + EXAMPLES_EN,
    user: `Identify idioms in this sentence.\nSource (en): ${indexed}`,
  };
}
