const LLM_BASE = process.env.GROQ_API_URL || 'https://api.groq.com/openai/v1';
const LLM_URL = `${LLM_BASE}/chat/completions`;
const MODEL = 'openai/gpt-oss-120b';

const MAX_RETRIES = 5;
const BASE_DELAY_MS = 500;
const MAX_DELAY_MS = 16_000;

// v6t prompt from experiments/expression-detection/prompt.ts
// Includes: boundary guidance, negative examples, translation context support
const SYSTEM_PROMPT = `You are a linguistic analysis tool. Given a sentence with indexed tokens, identify idioms and fixed multi-word units whose meaning is not obvious from the individual words.
A translation is provided for context to help you understand the sentence. Detect idioms in the SOURCE sentence only. Do not detect idioms in the translation.

Types to detect:
- Idioms and fixed phrases ("op het nippertje", "non vedo l'ora", "Il y avait", "escurrir el bulto", "er niks wijzer van wordt")
- Fixed collocations ("in elk geval", "de laatste tijd", "heen en weer", "à travers", "de nuevo", "in fretta", "tutt'a un tratto")
- Compound prepositions/conjunctions ("ten spijt", "ter grootte van", "ook al", "hasta que", "debajo de", "jusqu'à ce que")

Do NOT detect: compound tenses (had gelezen, avait vu), regular preposition phrases (in de kamer), adjective+noun pairs (grote ogen), verb+preposition (kijkt naar), or separable verbs (bel...op, fing...an).
Include only the core idiom tokens. Do not include subject pronouns (il, ça, je), articles, or surrounding words that are not part of the fixed expression itself.

Rules:
- Output one idiom per line
- Format: [index1,index2,...] word1...word2 (type: meaning)
- If no idioms found, output: NONE
- Use EXACT token indices as given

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

NONE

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

const LINE_PATTERN = /^\[([^\]]+)\]\s+(.+?)\s+\((.+)\)\s*$/;

/** Parse LLM idiom detection output into index groups */
export function parseIdiomResponse(raw: string): { indices: number[] }[] {
  if (!raw.trim() || raw.trim().toUpperCase() === 'NONE') return [];

  const results: { indices: number[] }[] = [];
  for (const line of raw.split('\n')) {
    const match = line.match(LINE_PATTERN);
    if (!match) continue;

    const indices = match[1].split(',').map(s => parseInt(s.trim(), 10)).filter(n => !isNaN(n));
    if (indices.length >= 2) {
      results.push({ indices });
    }
  }
  return results;
}

/** Call Groq API for idiom detection with retry logic */
async function callGroqIdiomDetection(
  apiKey: string,
  srcTokens: string[],
  sourceLang: string,
  translation?: string,
): Promise<string> {
  const indexed = srcTokens.map((t, i) => `${i}:${t}`).join(' ');
  let userPrompt = `Identify idioms in this sentence.\nSource (${sourceLang}): ${indexed}`;
  if (translation) {
    userPrompt += `\nTranslation (en): ${translation}`;
  }

  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    if (attempt > 0) {
      const baseDelay = Math.min(BASE_DELAY_MS * Math.pow(2, attempt - 1), MAX_DELAY_MS);
      const jitter = baseDelay * 0.2 * Math.random();
      await new Promise(resolve => setTimeout(resolve, baseDelay + jitter));
    }

    const resp = await fetch(LLM_URL, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: MODEL,
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: userPrompt },
        ],
        temperature: 0.0,
        max_completion_tokens: 4096,
        reasoning_effort: 'medium',
      }),
    });

    if (resp.ok) {
      const data = await resp.json();
      const content = data.choices?.[0]?.message?.content;
      if (!content) throw new Error('Groq returned empty content');
      return content;
    }

    const status = resp.status;
    const errBody = await resp.text().catch(() => '');

    if (status === 429 || status >= 500) {
      lastError = new Error(`Groq ${status}: ${errBody.slice(0, 200)}`);
      const retryAfter = resp.headers.get('retry-after');
      if (retryAfter && attempt < MAX_RETRIES) {
        const retryMs = parseInt(retryAfter, 10) * 1000;
        if (!isNaN(retryMs) && retryMs > 0 && retryMs <= MAX_DELAY_MS) {
          await new Promise(resolve => setTimeout(resolve, retryMs));
        }
      }
      continue;
    }

    throw new Error(`Groq API error ${status}: ${errBody.slice(0, 200)}`);
  }

  throw lastError ?? new Error('Groq idiom detection failed after retries');
}

// ── Verification ──

const VERIFY_SYSTEM_PROMPT = `You are a linguistic expert helping language learners. Given a sentence and a highlighted phrase, determine if a learner would need to know this phrase as a unit to understand its meaning.

Answer YES if any of these apply:
- The phrase is an idiom whose meaning cannot be guessed from the individual words (e.g. "op het nippertje" = just in time)
- The phrase is a fixed expression or set phrase that must be learned as a unit (e.g. "de temps en temps" = from time to time)
- The phrase is a compound preposition or conjunction (e.g. "jusqu'à ce que" = until, "debajo de" = under)
- The phrase has a figurative or non-literal meaning (e.g. "Dit kost u het leven" = this will cost you your life)

Answer NO only if the phrase is fully compositional — a learner who knows each word individually would immediately understand the combined meaning with no ambiguity (e.g. "la grande maison" = the big house, "opened the door").

Answer YES or NO, then explain in one sentence.`;

/** Verify a single idiom candidate. Returns true if it should be kept. */
async function verifyIdiomCandidate(
  apiKey: string,
  srcTokens: string[],
  sourceLang: string,
  candidateIndices: number[],
  translation?: string,
): Promise<boolean> {
  const source = srcTokens.join(' ');
  const phraseText = candidateIndices.map(i => srcTokens[i]).join(' ');

  let userPrompt = `Source (${sourceLang}): ${source}`;
  if (translation) {
    userPrompt += `\nTranslation (en): ${translation}`;
  }
  userPrompt += `\nPhrase: "${phraseText}" [tokens ${candidateIndices.join(',')}]`;
  userPrompt += `\n\nIs this an idiom?`;

  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    if (attempt > 0) {
      const baseDelay = Math.min(BASE_DELAY_MS * Math.pow(2, attempt - 1), MAX_DELAY_MS);
      const jitter = baseDelay * 0.2 * Math.random();
      await new Promise(resolve => setTimeout(resolve, baseDelay + jitter));
    }

    const resp = await fetch(LLM_URL, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: MODEL,
        messages: [
          { role: 'system', content: VERIFY_SYSTEM_PROMPT },
          { role: 'user', content: userPrompt },
        ],
        temperature: 0.0,
        max_completion_tokens: 4096,
        reasoning_effort: 'medium',
      }),
    });

    if (resp.ok) {
      const data = await resp.json();
      const content = data.choices?.[0]?.message?.content?.trim() ?? '';
      const firstWord = content.split(/\s+/)[0]?.toUpperCase().replace(/[^A-Z]/g, '');
      return firstWord !== 'NO'; // fail-open: YES or unparseable → keep
    }

    const status = resp.status;
    const errBody = await resp.text().catch(() => '');

    if (status === 429 || status >= 500) {
      lastError = new Error(`Groq ${status}: ${errBody.slice(0, 200)}`);
      const retryAfter = resp.headers.get('retry-after');
      if (retryAfter && attempt < MAX_RETRIES) {
        const retryMs = parseInt(retryAfter, 10) * 1000;
        if (!isNaN(retryMs) && retryMs > 0 && retryMs <= MAX_DELAY_MS) {
          await new Promise(resolve => setTimeout(resolve, retryMs));
        }
      }
      continue;
    }

    // Non-retryable error: fail-open
    console.error(`Idiom verify error ${status}: ${errBody.slice(0, 100)}`);
    return true;
  }

  // All retries exhausted: fail-open
  console.error(`Idiom verify failed after retries: ${lastError?.message}`);
  return true;
}

// ── Public API ──

export interface IdiomDetectionInput {
  srcTokens: string[];
  sourceLang: string;
  translation?: string;
}

/** Detect idioms in a single sentence, with verification pass */
export async function detectIdioms(
  apiKey: string,
  input: IdiomDetectionInput,
): Promise<{ indices: number[] }[]> {
  const raw = await callGroqIdiomDetection(apiKey, input.srcTokens, input.sourceLang, input.translation);
  const candidates = parseIdiomResponse(raw);

  if (candidates.length === 0) return [];

  // Verify each candidate concurrently
  const verifyResults = await Promise.allSettled(
    candidates.map(c =>
      verifyIdiomCandidate(apiKey, input.srcTokens, input.sourceLang, c.indices, input.translation)
    )
  );

  return candidates.filter((_, i) => {
    const result = verifyResults[i];
    if (result.status === 'fulfilled') return result.value;
    // Verification failed: fail-open
    return true;
  });
}

/** Detect idioms in multiple sentences concurrently */
export async function detectIdiomsBatch(
  apiKey: string,
  inputs: IdiomDetectionInput[],
): Promise<{ indices: number[] }[][]> {
  const settled = await Promise.allSettled(
    inputs.map(input => detectIdioms(apiKey, input))
  );

  return settled.map((r, i) => {
    if (r.status === 'fulfilled') return r.value;
    console.error(
      `Idiom detection failed for sentence ${i} (${inputs[i].srcTokens.slice(0, 5).join(' ')}...):`,
      r.reason?.message ?? r.reason
    );
    return []; // Graceful degradation
  });
}
