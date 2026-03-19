/**
 * Measure token usage across the full pipeline for a single page of text.
 *
 * Usage: npx tsx experiments/expression-detection/measure-pipeline.ts
 */

import { callLLM, type LLMResponse } from './llm';

// ── Tokenizer (from webapp) ──
function tokenize(text: string): string[] {
  const raw = text.match(/[\p{L}\p{N}_'-]+/gu) || [];
  return raw
    .map(t => {
      const stripped = t.replace(/^['"]+|['"]+$/g, '');
      if (!stripped) return null;
      return stripped.length >= 2 ? stripped : t;
    })
    .filter((t): t is string => t !== null);
}

// ── Prompts (copied from production) ──
const TRANSLATE_SYSTEM = `You are a translator helping language learners read foreign texts. The reader sees the original text alongside your translation, so make it easy for them to see how the two correspond. Split the text into sentences and translate each.

Priorities (in order):
1. Accuracy — the meaning must be correct and complete
2. Structural closeness — mirror the source sentence structure where English allows it
3. Cognate preference — when two English words work equally well, pick the one closer to the source word (e.g. "restaurant" not "eatery", "reserve" not "book", "person" not "guy")
4. Natural English — the result should still read as correct, understandable English

Specific rules:
- Preserve source text exactly
- Idioms and fixed expressions: translate to their English equivalent, NOT word-by-word
- Word order: follow the source order when English grammar permits, but never produce ungrammatical English
- Keep dialogue with its attribution as one sentence
- Abbreviations (Dr., Prof., etc.) are not sentence boundaries
- Use straight quotes (' and ") in translations
- Translate faithfully including profanity and slang

Format:
1. [source] ||| [translation]
2. [source] ||| [translation]`;

const ALIGN_SYSTEM = `You are a word alignment tool for language learning. Given numbered source and target tokens, output the alignment as index pairs.

Format:
- One alignment per line: src_index -> tgt_index
- For multiple targets: src_index -> tgt_index, tgt_index
- If two source words map to the same target, write two separate lines
- Skip words with no semantic match
- Use ONLY the numbers from the input

Patterns to handle:
- Separable verbs (Dutch/German): each part -> the target verb index, on separate lines
- Compound words: one source index -> all target indices with commas
- Compound tenses: align auxiliary and participle to their respective targets
- Clitics/reflexives: each clitic -> what it semantically represents
- Idioms: align the closest word pairs, skip unmappable words

Example — separable verb:
Source (nl): 0:Ik 1:bel 2:je 3:morgen 4:op
Target (en): 0:I 1:will 2:call 3:you 4:tomorrow

0 -> 0
1 -> 2
2 -> 3
3 -> 4
4 -> 2

Example — compound word:
Source (nl): 0:De 1:fietsenstalling 2:was 3:vol
Target (en): 0:The 1:bicycle 2:parking 3:area 4:was 5:full

0 -> 0
1 -> 1, 2, 3
2 -> 4
3 -> 5`;

const IDIOM_SYSTEM = `You are a linguistic analysis tool. Given a sentence with indexed tokens, identify idioms and fixed multi-word units whose meaning is not obvious from the individual words.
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

const VERIFY_SYSTEM = `You are a linguistic expert helping language learners. Given a sentence and a highlighted phrase, determine if a learner would need to know this phrase as a unit to understand its meaning.

Answer YES if any of these apply:
- The phrase is an idiom whose meaning cannot be guessed from the individual words (e.g. "op het nippertje" = just in time)
- The phrase is a fixed expression or set phrase that must be learned as a unit (e.g. "de temps en temps" = from time to time)
- The phrase is a compound preposition or conjunction (e.g. "jusqu'à ce que" = until, "debajo de" = under)
- The phrase has a figurative or non-literal meaning (e.g. "Dit kost u het leven" = this will cost you your life)

Answer NO only if the phrase is fully compositional — a learner who knows each word individually would immediately understand the combined meaning with no ambiguity (e.g. "la grande maison" = the big house, "opened the door").

Answer YES or NO, then explain in one sentence.`;

// ── Types ──
interface CallLog {
  step: string;
  detail: string;
  model: string;
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
}

const callLog: CallLog[] = [];

function logCall(step: string, detail: string, resp: LLMResponse, model: string) {
  callLog.push({
    step,
    detail,
    model,
    prompt_tokens: resp.usage.prompt_tokens,
    completion_tokens: resp.usage.completion_tokens,
    total_tokens: resp.usage.total_tokens,
  });
}

// ── Pipeline steps ──

async function translate(text: string): Promise<{ original: string; translation: string }[]> {
  const resp = await callLLM(
    TRANSLATE_SYSTEM,
    `Translate this Dutch to English:\n\n${text}`,
    'llama-3.3-70b',
    'none',
  );
  logCall('translation', 'full page', resp, 'llama-3.3-70b');

  const LINE_PATTERN = /^(?:\d+\.\s*)?(.+?)\s*\|\|\|\s*(.+)$/;
  const sentences: { original: string; translation: string }[] = [];
  for (const line of resp.content.split('\n')) {
    const match = line.match(LINE_PATTERN);
    if (match) {
      sentences.push({ original: match[1].trim(), translation: match[2].trim() });
    }
  }
  return sentences;
}

async function alignSentence(srcTokens: string[], tgtTokens: string[], label: string) {
  const src = srcTokens.map((t, i) => `${i}:${t}`).join(' ');
  const tgt = tgtTokens.map((t, i) => `${i}:${t}`).join(' ');
  const resp = await callLLM(
    ALIGN_SYSTEM,
    `Align these words:\nSource (nl): ${src}\nTarget (en): ${tgt}`,
    'gpt-oss-120b',
    'medium',
  );
  logCall('alignment', label, resp, 'gpt-oss-120b');
  return resp;
}

async function detectIdioms(srcTokens: string[], translation: string, label: string) {
  const indexed = srcTokens.map((t, i) => `${i}:${t}`).join(' ');
  const resp = await callLLM(
    IDIOM_SYSTEM,
    `Identify idioms in this sentence.\nSource (nl): ${indexed}\nTranslation (en): ${translation}`,
    'gpt-oss-120b',
    'medium',
  );
  logCall('idiom_detection', label, resp, 'gpt-oss-120b');
  return resp;
}

const IDIOM_LINE = /^\[([^\]]+)\]\s+(.+?)\s+\((.+)\)\s*$/;

function parseIdiomResponse(raw: string): { indices: number[] }[] {
  if (!raw.trim() || raw.trim().toUpperCase() === 'NONE') return [];
  const results: { indices: number[] }[] = [];
  for (const line of raw.split('\n')) {
    const match = line.match(IDIOM_LINE);
    if (!match) continue;
    const indices = match[1].split(',').map(s => parseInt(s.trim(), 10)).filter(n => !isNaN(n));
    if (indices.length >= 2) results.push({ indices });
  }
  return results;
}

async function verifyIdiom(srcTokens: string[], indices: number[], translation: string, label: string) {
  const source = srcTokens.join(' ');
  const phraseText = indices.map(i => srcTokens[i]).join(' ');
  let userPrompt = `Source (nl): ${source}`;
  userPrompt += `\nTranslation (en): ${translation}`;
  userPrompt += `\nPhrase: "${phraseText}" [tokens ${indices.join(',')}]`;
  userPrompt += `\n\nIs this an idiom?`;

  const resp = await callLLM(VERIFY_SYSTEM, userPrompt, 'gpt-oss-120b', 'medium');
  logCall('idiom_verification', label, resp, 'gpt-oss-120b');
  return resp;
}

// ── Main ──

const TEXT = `De gerant wees nu met zijn pink naar iets op onze tafel. Naar het waxinelichtje, dacht ik eerst – alle tafels hadden in plaats van een kaars, of kaarsen, een waxinelichtje – maar de pink wees naar het schaaltje met olijven dat de gerant daar kennelijk zojuist had neergezet. Ik kon me in elk geval niet herinneren dat het er al stond toen hij de stoelen voor ons naar achteren had geschoven. Wanneer had hij het schaaltje neergezet? Ik werd bevangen door een korte maar hevige vlaag van paniek. Het gebeurde me de laatste tijd vaker dat er opeens flarden weg waren – happen uit de tijd, lege ogenblikken waarin ik kennelijk met mijn gedachten elders was geweest.

'Dit zijn Griekse olijven uit de Peloponnesos, licht besprenkeld met een eerste oogst extra vergine olijfolie uit Noord-Sardinië, en afgemaakt met rozemarijn uit…'

Bij het uitspreken van deze zin had de gerant zich iets meer naar ons tafeltje toegebogen, toch was hij amper te verstaan geweest; het laatste gedeelte van de zin viel zelfs in zijn geheel weg, waardoor de herkomst van de rozemarijn ons onthouden werd. Nu kon dergelijke informatie mij over het algemeen gestolen worden, voor mijn part kwam de rozemarijn uit het Ruhrgebied of uit de Ardennen, maar ik vond het al ruimschoots te veel gelul voor alleen een schaaltje met olijven, en ik had geen zin om hem er zomaar mee weg te laten komen.

Bovendien was er die pink. Waarom wees iemand met zijn pink? Was dit chic? Hoorde het soms bij het pak met de fijne blauwe streepjes, zoals het lichtblauwe zakdoekje? Of had de man gewoon iets te verbergen? Zijn overige vingers kregen we immers niet te zien, die had hij in de palm van zijn hand gevouwen, zodat ze aan het oog werden onttrokken – misschien waren ze bedekt met schimmeleczeem of symptomen van een niet te behandelen ziekte.

'Afgemaakt?' zei ik.

'Ja, afgemaakt met rozemarijn. Afgemaakt wil zeggen dat…'`;

async function main() {
  console.log('=== Pipeline Token Usage Measurement ===\n');
  const wordCount = TEXT.split(/\s+/).length;
  console.log(`Input: ${wordCount} words\n`);

  // Step 1: Translation
  console.log('--- Step 1: Translation ---');
  const sentences = await translate(TEXT);
  console.log(`  → ${sentences.length} sentences\n`);
  for (const s of sentences) {
    const preview = s.original.length > 60 ? s.original.slice(0, 60) + '...' : s.original;
    console.log(`  ${preview}`);
  }

  // Step 2: Alignment (sequential to avoid rate limits)
  console.log('\n--- Step 2: Alignment ---');
  for (const s of sentences) {
    const srcTokens = tokenize(s.original);
    const tgtTokens = tokenize(s.translation);
    const label = s.original.slice(0, 45);
    console.log(`  [${srcTokens.length}→${tgtTokens.length} tok] ${label}...`);
    await alignSentence(srcTokens, tgtTokens, label);
    await new Promise(r => setTimeout(r, 300));
  }

  // Step 3: Idiom detection (sequential)
  console.log('\n--- Step 3: Idiom Detection ---');
  const idiomCandidates: { srcTokens: string[]; translation: string; indices: number[]; label: string }[] = [];

  for (const s of sentences) {
    const srcTokens = tokenize(s.original);
    const label = s.original.slice(0, 45);
    console.log(`  ${label}...`);
    const result = await detectIdioms(srcTokens, s.translation, label);

    const parsed = parseIdiomResponse(result.content);
    if (parsed.length > 0) {
      for (const line of result.content.split('\n').filter(l => l.trim() && l.trim() !== 'NONE')) {
        console.log(`    → ${line}`);
      }
      for (const p of parsed) {
        idiomCandidates.push({ srcTokens, translation: s.translation, indices: p.indices, label });
      }
    } else {
      console.log(`    → NONE`);
    }
    await new Promise(r => setTimeout(r, 300));
  }

  // Step 4: Idiom verification (sequential)
  console.log(`\n--- Step 4: Idiom Verification (${idiomCandidates.length} candidates) ---`);
  for (const c of idiomCandidates) {
    const phrase = c.indices.map(i => c.srcTokens[i]).join(' ');
    console.log(`  "${phrase}"`);
    const result = await verifyIdiom(c.srcTokens, c.indices, c.translation, `verify: ${phrase}`);
    console.log(`    → ${result.content.trim().split('\n')[0]}`);
    await new Promise(r => setTimeout(r, 300));
  }

  // ── Summary ──
  console.log('\n\n========================================');
  console.log('         TOKEN USAGE SUMMARY');
  console.log('========================================\n');

  const byStep: Record<string, { calls: number; prompt: number; completion: number; total: number }> = {};
  for (const log of callLog) {
    if (!byStep[log.step]) byStep[log.step] = { calls: 0, prompt: 0, completion: 0, total: 0 };
    byStep[log.step].calls++;
    byStep[log.step].prompt += log.prompt_tokens;
    byStep[log.step].completion += log.completion_tokens;
    byStep[log.step].total += log.total_tokens;
  }

  let grandPrompt = 0, grandCompletion = 0, grandTotal = 0, grandCalls = 0;

  for (const [step, stats] of Object.entries(byStep)) {
    const avgPrompt = Math.round(stats.prompt / stats.calls);
    const avgCompletion = Math.round(stats.completion / stats.calls);
    console.log(`${step} (${stats.calls} calls):`);
    console.log(`  Prompt:     ${stats.prompt.toLocaleString()} (avg ${avgPrompt}/call)`);
    console.log(`  Completion: ${stats.completion.toLocaleString()} (avg ${avgCompletion}/call)`);
    console.log(`  Total:      ${stats.total.toLocaleString()}`);
    console.log();
    grandPrompt += stats.prompt;
    grandCompletion += stats.completion;
    grandTotal += stats.total;
    grandCalls += stats.calls;
  }

  console.log('----------------------------------------');
  console.log(`GRAND TOTAL: ${grandCalls} API calls`);
  console.log(`  Prompt:     ${grandPrompt.toLocaleString()}`);
  console.log(`  Completion: ${grandCompletion.toLocaleString()}`);
  console.log(`  Total:      ${grandTotal.toLocaleString()}`);

  // Per-call detail table
  console.log('\n--- Per-Call Detail ---');
  console.log(`${'Step'.padEnd(20)} ${'Detail'.padEnd(45)} ${'Prompt'.padStart(8)} ${'Compl'.padStart(8)} ${'Total'.padStart(8)}`);
  console.log('-'.repeat(93));
  for (const log of callLog) {
    const detail = log.detail.length > 43 ? log.detail.slice(0, 43) + '..' : log.detail;
    console.log(`${log.step.padEnd(20)} ${detail.padEnd(45)} ${String(log.prompt_tokens).padStart(8)} ${String(log.completion_tokens).padStart(8)} ${String(log.total_tokens).padStart(8)}`);
  }
}

main().catch(err => {
  console.error('Fatal:', err);
  process.exit(1);
});
