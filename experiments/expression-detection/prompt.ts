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

const SYSTEM_PROMPT = `You are a linguistic analysis tool. Given a sentence with indexed tokens, identify idioms and fixed multi-word units whose meaning is not obvious from the individual words.

Types to detect:
- Idioms and fixed phrases ("op het nippertje", "non vedo l'ora", "Il y avait", "escurrir el bulto", "er niks wijzer van wordt")
- Fixed collocations ("in elk geval", "de laatste tijd", "heen en weer", "à travers", "de nuevo", "in fretta", "tutt'a un tratto")
- Compound prepositions/conjunctions ("ten spijt", "ter grootte van", "ook al", "hasta que", "debajo de", "jusqu'à ce que")

Do NOT detect: compound tenses (had gelezen, avait vu), regular preposition phrases (in de kamer), adjective+noun pairs (grote ogen), verb+preposition (kijkt naar), or separable verbs (bel...op, fing...an).

Rules:
- Output one idiom per line
- Format: [index1,index2,...] word1...word2 (type: meaning)
- If no idioms found, output: NONE
- Use EXACT token indices as given`;

const SINGLE_EXAMPLE = `

Example:
Source (nl): 0:Hij 1:had 2:het 3:in 4:elk 5:geval 6:op 7:het 8:nippertje 9:gered

[3,4,5] in elk geval (collocation: in any case)
[6,7,8] op het nippertje (idiom: in the nick of time)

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

export type PromptVersion = 'v1' | 'v2' | 'v3' | 'v4' | 'v5' | 'v6' | 'v6t' | 'v7';

const BOUNDARY_GUIDANCE = `\nInclude only the core idiom tokens. Do not include subject pronouns (il, ça, je), articles, or surrounding words that are not part of the fixed expression itself.`;

const NEGATIVE_EXAMPLES = `

Example — not an idiom:
Source (nl): 0:Hij 1:trok 2:zijn 3:jas 4:aan 5:en 6:ging 7:naar 8:buiten

NONE (zijn jas aantrekken = regular verb + object, compositional meaning)

Example — not an idiom:
Source (fr): 0:Elle 1:a 2:acheté 3:la 4:grande 5:maison 6:près 7:du 8:lac

NONE (la grande maison = adjective + noun, literal meaning)

Example — not an idiom:
Source (nl): 0:Er 1:was 2:veel 3:te 4:vertellen 5:over 6:de 7:reis

NONE (veel te vertellen = regular infinitive construction, compositional)

Example — not an idiom:
Source (it): 0:Maria 1:ha 2:aperto 3:la 4:porta 5:e 6:è 7:entrata

NONE (aperto la porta = opened the door, literal meaning)

Example — correct boundary (do not include subject pronoun):
Source (fr): 0:Il 1:pensait 2:que 3:ça 4:ne 5:valait 6:pas 7:la 8:peine 9:de 10:continuer

[4,5,6,7,8] ne valait pas la peine (idiom: not worth it)`;

const SYSTEM_PROMPT_V6 = SYSTEM_PROMPT + BOUNDARY_GUIDANCE + SINGLE_EXAMPLE + NEGATIVE_EXAMPLES;

const TRANSLATION_CONTEXT_INSTRUCTION = `\nA translation is provided for context to help you understand the sentence. Detect idioms in the SOURCE sentence only. Do not detect idioms in the translation.`;

const SYSTEM_PROMPT_V6T = SYSTEM_PROMPT + TRANSLATION_CONTEXT_INSTRUCTION + BOUNDARY_GUIDANCE + SINGLE_EXAMPLE + NEGATIVE_EXAMPLES;

const SELF_VERIFY_INSTRUCTION = `\nBefore reporting a phrase, ask yourself: would a language learner who knows each word individually already understand the combined meaning? If yes, do NOT report it. Only report phrases where the meaning as a unit is different from or not obvious from the parts. For example, "la grande maison" (the big house) is obvious from parts — skip it. But "op het nippertje" (just in time) is not guessable from "op", "het", "nippertje" — report it.`;

const SYSTEM_PROMPT_V7 = SYSTEM_PROMPT + TRANSLATION_CONTEXT_INSTRUCTION + SELF_VERIFY_INSTRUCTION + BOUNDARY_GUIDANCE + SINGLE_EXAMPLE + NEGATIVE_EXAMPLES;

export function buildSinglePrompt(
  tokens: string[],
  lang: string,
  version: PromptVersion = 'v5',
  translation?: string,
): {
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
  if (version === 'v7') {
    let userMsg = `Identify idioms in this sentence.\nSource (${lang}): ${indexed}`;
    if (translation) {
      userMsg += `\nTranslation (en): ${translation}`;
    }
    return {
      system: SYSTEM_PROMPT_V7,
      user: userMsg,
    };
  }
  if (version === 'v6t') {
    let userMsg = `Identify idioms in this sentence.\nSource (${lang}): ${indexed}`;
    if (translation) {
      userMsg += `\nTranslation (en): ${translation}`;
    }
    return {
      system: SYSTEM_PROMPT_V6T,
      user: userMsg,
    };
  }
  if (version === 'v6') {
    return {
      system: SYSTEM_PROMPT_V6,
      user: `Identify idioms in this sentence.\nSource (${lang}): ${indexed}`,
    };
  }
  // v2-v5 all use the same prompt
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
