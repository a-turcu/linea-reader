const SYSTEM_PROMPT_V1 = `You are a linguistic analysis tool. Given a sentence with indexed tokens, identify multi-word expressions that function as single semantic units.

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

const SINGLE_EXAMPLE_V1 = `

Example:
Source (nl): 0:Ik 1:bel 2:je 3:morgen 4:op

[1,4] bel...op (separable verb: opbellen)

Example:
Source (it): 0:Non 1:vedo 2:l'ora 3:di 4:vederti

[0,1,2] Non vedo l'ora (idiom: can't wait)

Example:
Source (de): 0:Er 1:fing 2:an 3:zu 4:lesen

[1,2] fing...an (separable verb: anfangen)`;

const SYSTEM_PROMPT = `You are a linguistic analysis tool. Given a sentence with indexed tokens, identify idioms, separable verbs, and fixed multi-word units whose meaning is not obvious from the individual words.

Types to detect:
- Separable verbs split across the sentence (Dutch: "bel...op" = opbellen, German: "fing...an" = anfangen)
- Idioms and fixed phrases ("op het nippertje", "non vedo l'ora", "Il y avait", "escurrir el bulto")
- Fixed collocations ("in elk geval", "de laatste tijd", "heen en weer", "à travers", "de nuevo", "in fretta", "tutt'a un tratto")
- Compound prepositions/conjunctions ("ten spijt", "ter grootte van", "ook al", "hasta que", "debajo de", "jusqu'à ce que")

Do NOT detect: compound tenses (had gelezen, avait vu), regular preposition phrases (in de kamer), adjective+noun pairs (grote ogen), or unseparated verb+preposition (kijkt naar).

Rules:
- Output one idiom per line
- Format: [index1,index2,...] word1...word2 (type: meaning)
- If no idioms found, output: NONE
- Use EXACT token indices as given`;

const SINGLE_EXAMPLE = `

Example:
Source (nl): 0:Ik 1:bel 2:je 3:morgen 4:op

[1,4] bel...op (separable verb: opbellen)

Example:
Source (nl): 0:Hij 1:had 2:het 3:in 4:elk 5:geval 6:op 7:het 8:nippertje 9:gered

[3,4,5] in elk geval (collocation: in any case)
[6,7,8] op het nippertje (idiom: in the nick of time)

Example:
Source (de): 0:Er 1:fing 2:an 3:zu 4:lesen

[1,2] fing...an (separable verb: anfangen)

Example:
Source (fr): 0:Il 1:y 2:avait 3:de 4:temps 5:en 6:temps 7:un 8:bruit

[0,1,2] Il y avait (idiom: there was)
[3,4,5,6] de temps en temps (idiom: from time to time)

Example:
Source (it): 0:Non 1:vedo 2:l'ora 3:di 4:vederti 5:disse 6:tutt'a 7:un 8:tratto

[0,1,2] Non vedo l'ora (idiom: can't wait)
[6,7,8] tutt'a un tratto (idiom: all of a sudden)

Example:
Source (es): 0:Por 1:ultimo 2:se 3:mordio 4:la 5:lengua 6:debajo 7:de 8:la 9:mesa

[0,1] Por ultimo (collocation: finally)
[2,3,4,5] se mordio la lengua (idiom: bit one's tongue)
[6,7] debajo de (compound preposition: under)

Example — no idioms:
Source (nl): 0:Hij 1:had 2:het 3:boek 4:al 5:gelezen 6:en 7:keek 8:naar 9:de 10:kast

NONE`;

export type PromptVersion = 'v1' | 'v2' | 'v3' | 'v4';

export function buildSinglePrompt(tokens: string[], lang: string, version: PromptVersion = 'v4'): {
  system: string;
  user: string;
} {
  const indexed = tokens.map((t, i) => `${i}:${t}`).join(' ');
  if (version === 'v1') {
    return {
      system: SYSTEM_PROMPT_V1 + SINGLE_EXAMPLE_V1,
      user: `Identify multi-word expressions in this sentence.\nSource (${lang}): ${indexed}`,
    };
  }
  return {
    system: SYSTEM_PROMPT + SINGLE_EXAMPLE,
    user: `Identify idioms in this sentence.\nSource (${lang}): ${indexed}`,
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
