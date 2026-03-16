import { callLLM, type ReasoningEffort } from './llm';

const VERIFY_SYSTEM = `You are a linguistic expert helping language learners. Given a sentence and a highlighted phrase, determine if a learner would need to know this phrase as a unit to understand its meaning.

Answer YES if any of these apply:
- The phrase is an idiom whose meaning cannot be guessed from the individual words (e.g. "op het nippertje" = just in time)
- The phrase is a fixed expression or set phrase that must be learned as a unit (e.g. "de temps en temps" = from time to time)
- The phrase is a compound preposition or conjunction (e.g. "jusqu'à ce que" = until, "debajo de" = under)
- The phrase has a figurative or non-literal meaning (e.g. "Dit kost u het leven" = this will cost you your life)

Answer NO only if the phrase is fully compositional — a learner who knows each word individually would immediately understand the combined meaning with no ambiguity (e.g. "la grande maison" = the big house, "opened the door").

Answer YES or NO, then explain in one sentence.`;

export interface VerifyResult {
  keep: boolean;
  reason: string;
  raw: string;
}

/** Verify a single idiom candidate */
export async function verifyCandidate(
  sourceTokens: string[],
  lang: string,
  translation: string | undefined,
  candidateIndices: number[],
  reasoning: ReasoningEffort = 'medium',
): Promise<VerifyResult> {
  const source = sourceTokens.join(' ');
  const phraseText = candidateIndices.map(i => sourceTokens[i]).join(' ');

  let userPrompt = `Source (${lang}): ${source}`;
  if (translation) {
    userPrompt += `\nTranslation (en): ${translation}`;
  }
  userPrompt += `\nPhrase: "${phraseText}" [tokens ${candidateIndices.join(',')}]`;
  userPrompt += `\n\nIs this an idiom?`;

  const resp = await callLLM(VERIFY_SYSTEM, userPrompt, 'gpt-oss-120b', reasoning);
  const raw = resp.content.trim();

  // Parse YES/NO from first word
  const firstWord = raw.split(/\s+/)[0]?.toUpperCase().replace(/[^A-Z]/g, '');
  if (firstWord === 'NO') {
    return { keep: false, reason: raw, raw };
  }
  // YES or unparseable → keep (fail-open)
  return { keep: true, reason: raw, raw };
}
