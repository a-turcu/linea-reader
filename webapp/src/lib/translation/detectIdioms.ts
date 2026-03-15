const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
const MODEL = 'openai/gpt-oss-120b';

const MAX_RETRIES = 5;
const BASE_DELAY_MS = 500;
const MAX_DELAY_MS = 16_000;

// v5 prompt from experiments/expression-detection/prompt.ts
// Note: uses language codes (nl, it, de, fr, es) in the user prompt, matching what was tested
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

NONE`;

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
): Promise<string> {
  const indexed = srcTokens.map((t, i) => `${i}:${t}`).join(' ');
  const userPrompt = `Identify idioms in this sentence.\nSource (${sourceLang}): ${indexed}`;

  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    if (attempt > 0) {
      const baseDelay = Math.min(BASE_DELAY_MS * Math.pow(2, attempt - 1), MAX_DELAY_MS);
      const jitter = baseDelay * 0.2 * Math.random();
      await new Promise(resolve => setTimeout(resolve, baseDelay + jitter));
    }

    const resp = await fetch(GROQ_URL, {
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

// ── Public API ──

export interface IdiomDetectionInput {
  srcTokens: string[];
  sourceLang: string;
}

/** Detect idioms in a single sentence */
export async function detectIdioms(
  apiKey: string,
  input: IdiomDetectionInput,
): Promise<{ indices: number[] }[]> {
  const raw = await callGroqIdiomDetection(apiKey, input.srcTokens, input.sourceLang);
  return parseIdiomResponse(raw);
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
