const SYSTEM_PROMPT = `You are a linguistic analysis tool. Given a sentence with indexed tokens, identify multi-word expressions that function as single semantic units.

Types to detect:
- Separable verbs: parts of a verb split across the sentence (Dutch: "bel...op" = opbellen, German: "fing...an" = anfangen)
- Fixed idioms: phrases with non-compositional meaning (Italian: "prendere in giro" = to mock)
- Collocations: words that conventionally go together (French: "avoir beau" = despite trying)
- Phrasal constructions: compound prepositions, multi-word conjunctions, adverbs ("in spite of", "even though")

Rules:
- Output one expression per line
- Format: [index1,index2,...] word1...word2 (type: meaning)
- Only include genuine multi-word expressions, not regular word sequences
- If no expressions found, output: NONE
- Use EXACT token indices as given`;

const SINGLE_EXAMPLE = `

Example:
Source (nl): 0:Ik 1:bel 2:je 3:morgen 4:op

[1,4] bel...op (separable verb: opbellen)

Example:
Source (it): 0:Non 1:vedo 2:l'ora 3:di 4:vederti

[0,1,2] Non vedo l'ora (idiom: can't wait)

Example:
Source (de): 0:Er 1:fing 2:an 3:zu 4:lesen

[1,2] fing...an (separable verb: anfangen)`;

export function buildSinglePrompt(tokens: string[], lang: string): {
  system: string;
  user: string;
} {
  const indexed = tokens.map((t, i) => `${i}:${t}`).join(' ');
  return {
    system: SYSTEM_PROMPT + SINGLE_EXAMPLE,
    user: `Identify multi-word expressions in this sentence.\nSource (${lang}): ${indexed}`,
  };
}

export function buildBatchedPrompt(
  sentences: { tokens: string[]; lang: string; id: string }[],
): { system: string; user: string } {
  const batchExample = `

Example with multiple sentences:

Sentence 1 (nl): 0:Ik 1:bel 2:je 3:morgen 4:op
Sentence 2 (de): 0:Er 1:fing 2:an 3:zu 4:lesen

Sentence 1:
[1,4] bel...op (separable verb: opbellen)
Sentence 2:
[1,2] fing...an (separable verb: anfangen)`;

  const lines = sentences.map((s, i) => {
    const indexed = s.tokens.map((t, j) => `${j}:${t}`).join(' ');
    return `Sentence ${i + 1} (${s.lang}): ${indexed}`;
  });

  return {
    system: SYSTEM_PROMPT + batchExample,
    user: `Identify multi-word expressions in these sentences.\n\n${lines.join('\n')}`,
  };
}
