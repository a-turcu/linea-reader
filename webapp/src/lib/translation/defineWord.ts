/**
 * LLM-based word and expression definition using gpt-oss-120b on Groq.
 *
 * Generates structured definitions for individual words and multi-word expressions
 * to support click-to-define in the reader.
 */

import type { GroqUsage } from '@/types/translation';
import type { WordDefinition, ExpressionDefinition } from '@/types/definition';

const LLM_BASE = process.env.GROQ_API_URL || 'https://api.groq.com/openai/v1';
const LLM_URL = `${LLM_BASE}/chat/completions`;
const MODEL = 'openai/gpt-oss-120b';

const MAX_RETRIES = 5;
const BASE_DELAY_MS = 500;
const MAX_DELAY_MS = 16_000;

// ── System prompts ──

const WORD_SYSTEM = `You are a language learning assistant. A learner is reading a text and clicked on a word to learn more about it. They already see the word's aligned English translation from the text.

Your job: provide structured information that helps them understand and remember this word.

Rules:
- LEMMA: The dictionary form of the word — infinitive for verbs, singular nominative for nouns, masculine singular for adjectives. If the word is already in its dictionary form, repeat it as-is.
- PART_OF_SPEECH: Use the standard abbreviation (noun, verb, adj, adv, particle, prep, conj, det, pron)
- NOTE: ONLY include this line when the aligned translation is actively misleading or the word means something substantially different from what the alignment suggests. Examples where NOTE is needed: a dialectal spelling the learner won't recognize, a word whose aligned translation only captures one facet of a much broader meaning, or a false cognate. Do NOT add a NOTE for compound words, diminutives, cognates, or any case where the aligned translation is a reasonable equivalent — even if you could say something mildly interesting about the word.
- EXAMPLES: Two short, natural example sentences in the source language with English translations. Use the EXACT word form the learner encountered (not the standard/dictionary form). Use different contexts than the original sentence. Do not use bold or other formatting in examples.
- SYNONYMS: 2-3 synonyms in the SOURCE language (not English). Never include the word itself as a synonym.

Format your response EXACTLY as (omit the NOTE line entirely if not needed):
LEMMA: [dictionary form]
PART_OF_SPEECH: [part of speech]
NOTE: [only if alignment is misleading]
EXAMPLE_1: [source language sentence] ||| [English translation]
EXAMPLE_2: [source language sentence] ||| [English translation]
SYNONYMS: [word1], [word2], [word3]`;

const UNALIGNED_WORD_SYSTEM = `You are a language learning assistant. A learner is reading a text and clicked on a word to learn more about it. This word has no word-level alignment to the English translation — this typically happens with function words (articles, prepositions, particles, conjunctions), words absorbed into other translations, or words with no direct English equivalent.

Your job: provide structured information that helps them understand this word, including a brief translation and why it wasn't aligned.

Rules:
- LEMMA: The dictionary form of the word — infinitive for verbs, singular nominative for nouns, masculine singular for adjectives. If the word is already in its dictionary form, repeat it as-is.
- TRANSLATION: A brief English translation or equivalent (1-3 words).
- PART_OF_SPEECH: Use the standard abbreviation (noun, verb, adj, adv, particle, prep, conj, det, pron)
- NOTE: Briefly explain why this word has no alignment. Common reasons: it's a function word with no direct English equivalent, it was absorbed into the translation of an adjacent word, or the source language expresses something that English handles differently (e.g. separable verb prefixes, grammatical particles). Keep it to 1-2 sentences.
- EXAMPLES: Two short, natural example sentences in the source language with English translations. Use the EXACT word form the learner encountered. Use different contexts than the original sentence. Do not use bold or other formatting in examples.
- SYNONYMS: 2-3 synonyms in the SOURCE language (not English). Never include the word itself as a synonym.

Format your response EXACTLY as:
LEMMA: [dictionary form]
TRANSLATION: [brief English equivalent]
PART_OF_SPEECH: [part of speech]
NOTE: [why this word has no alignment]
EXAMPLE_1: [source language sentence] ||| [English translation]
EXAMPLE_2: [source language sentence] ||| [English translation]
SYNONYMS: [word1], [word2], [word3]`;

const EXPRESSION_SYSTEM = `You are a language learning assistant. A learner is reading a text and clicked on a multi-word expression. They can see the individual word alignments, but the expression's meaning is not obvious from those individual translations.

Your job: explain the figurative/idiomatic meaning and help them recognize this expression in the future.

Rules:
- CANONICAL_FORM: The expression in its base/dictionary form — verbs in infinitive, nouns in singular. For example, "waaide met alle winden mee" → "meewaaien met alle winden".
- MEANING: Explain the figurative meaning clearly. Include whether it's positive/negative/neutral and in what contexts it's typically used. Keep it to 2-3 sentences.
- EXAMPLES: Two natural example sentences in the source language with English translations. Show the expression used naturally — conjugate or adjust the expression to fit the sentence grammar. Do not use bold, asterisks, or other formatting in examples.
- SIMILAR: 2 similar expressions or idioms in English that convey the same idea. These should be actual idioms or set phrases, not just literal translations.

Format your response EXACTLY as:
CANONICAL_FORM: [base/dictionary form of the expression]
MEANING: [figurative definition, connotation, when to use it]
EXAMPLE_1: [source language sentence] ||| [English translation]
EXAMPLE_2: [source language sentence] ||| [English translation]
SIMILAR: [English expression 1], [English expression 2]`;

// ── Parsing helpers ──

/** Strip markdown bold (**text**) from a string. */
function stripMarkdownBold(text: string): string {
  return text.replace(/\*\*([^*]*)\*\*/g, '$1');
}

/** Parse an EXAMPLE_N line: "source ||| translation" into a DefinitionExample. */
function parseExampleLine(line: string): { source: string; translation: string } | null {
  const sepIdx = line.indexOf(' ||| ');
  if (sepIdx === -1) return null;
  const source = stripMarkdownBold(line.slice(0, sepIdx).trim());
  const translation = stripMarkdownBold(line.slice(sepIdx + 5).trim());
  return { source, translation };
}

// ── Response parsers (exported for testing) ──

export function parseWordResponse(raw: string): WordDefinition {
  const lines = raw.split('\n');

  let lemma: string | null = null;
  let translation: string | null = null;
  let partOfSpeech = '';
  let note: string | null = null;
  const examples: { source: string; translation: string }[] = [];
  let synonyms: string[] = [];

  // We need to handle multiline NOTE (though not expected for words, be safe)
  // Strategy: find known field lines; NOTE ends at the next known field.
  const KNOWN_FIELDS = /^(LEMMA|TRANSLATION|PART_OF_SPEECH|NOTE|EXAMPLE_\d+|SYNONYMS):/;

  let i = 0;
  while (i < lines.length) {
    const line = lines[i].trim();

    if (line.startsWith('LEMMA:')) {
      lemma = line.slice('LEMMA:'.length).trim() || null;
      i++;
    } else if (line.startsWith('TRANSLATION:')) {
      translation = line.slice('TRANSLATION:'.length).trim() || null;
      i++;
    } else if (line.startsWith('PART_OF_SPEECH:')) {
      partOfSpeech = line.slice('PART_OF_SPEECH:'.length).trim();
      i++;
    } else if (line.startsWith('NOTE:')) {
      const noteLines = [line.slice('NOTE:'.length).trim()];
      i++;
      // Collect continuation lines until the next known field
      while (i < lines.length && !KNOWN_FIELDS.test(lines[i].trim())) {
        const cont = lines[i].trim();
        if (cont) noteLines.push(cont);
        i++;
      }
      note = noteLines.join(' ').trim() || null;
    } else if (/^EXAMPLE_\d+:/.test(line)) {
      const content = line.replace(/^EXAMPLE_\d+:\s*/, '');
      const parsed = parseExampleLine(content);
      if (parsed) examples.push(parsed);
      i++;
    } else if (line.startsWith('SYNONYMS:')) {
      const raw = line.slice('SYNONYMS:'.length).trim();
      synonyms = raw
        .split(',')
        .map(s => s.trim())
        .filter(Boolean);
      i++;
    } else {
      i++;
    }
  }

  return {
    type: 'word',
    lemma,
    translation,
    partOfSpeech,
    note,
    examples,
    synonyms,
  };
}

export function parseExpressionResponse(raw: string): ExpressionDefinition {
  const lines = raw.split('\n');

  let canonicalForm: string | null = null;
  let meaning = '';
  const examples: { source: string; translation: string }[] = [];
  let similarExpressions: string[] = [];

  const KNOWN_FIELDS = /^(CANONICAL_FORM|MEANING|EXAMPLE_\d+|SIMILAR):/;

  let i = 0;
  while (i < lines.length) {
    const line = lines[i].trim();

    if (line.startsWith('CANONICAL_FORM:')) {
      canonicalForm = line.slice('CANONICAL_FORM:'.length).trim() || null;
      i++;
    } else if (line.startsWith('MEANING:')) {
      const meaningLines = [line.slice('MEANING:'.length).trim()];
      i++;
      // Collect continuation lines until the next known field
      while (i < lines.length && !KNOWN_FIELDS.test(lines[i].trim())) {
        const cont = lines[i].trim();
        if (cont) meaningLines.push(cont);
        i++;
      }
      meaning = meaningLines.join(' ').trim();
    } else if (/^EXAMPLE_\d+:/.test(line)) {
      const content = line.replace(/^EXAMPLE_\d+:\s*/, '');
      const parsed = parseExampleLine(content);
      if (parsed) examples.push(parsed);
      i++;
    } else if (line.startsWith('SIMILAR:')) {
      const raw = line.slice('SIMILAR:'.length).trim();
      similarExpressions = raw
        .split(',')
        .map(s => s.trim())
        .filter(Boolean);
      i++;
    } else {
      i++;
    }
  }

  return {
    type: 'expression',
    canonicalForm,
    meaning,
    examples,
    similarExpressions,
  };
}

// ── Groq API call with retry ──

async function callGroq(
  apiKey: string,
  systemPrompt: string,
  userPrompt: string,
): Promise<{ content: string; usage: GroqUsage }> {
  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    if (attempt > 0) {
      // Exponential backoff with jitter
      const baseDelay = Math.min(BASE_DELAY_MS * Math.pow(2, attempt - 1), MAX_DELAY_MS);
      const jitter = baseDelay * 0.2 * Math.random();
      const delay = baseDelay + jitter;
      await new Promise(resolve => setTimeout(resolve, delay));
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
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        temperature: 0.0,
        max_completion_tokens: 2048,
        reasoning_effort: 'medium',
      }),
    });

    if (resp.ok) {
      const data = await resp.json();
      const content = data.choices?.[0]?.message?.content;
      if (!content) throw new Error('Groq returned empty content');
      const usage: GroqUsage = {
        promptTokens: data.usage?.prompt_tokens ?? 0,
        completionTokens: data.usage?.completion_tokens ?? 0,
        totalTokens: data.usage?.total_tokens ?? 0,
        model: MODEL,
      };
      return { content, usage };
    }

    const status = resp.status;
    const errBody = await resp.text().catch(() => '');

    // Retry on rate limit or server errors
    if (status === 429 || status >= 500) {
      lastError = new Error(`Groq ${status}: ${errBody.slice(0, 200)}`);
      // Parse Retry-After header if present
      const retryAfter = resp.headers.get('retry-after');
      if (retryAfter && attempt < MAX_RETRIES) {
        const retryMs = parseInt(retryAfter, 10) * 1000;
        if (!isNaN(retryMs) && retryMs > 0 && retryMs <= MAX_DELAY_MS) {
          await new Promise(resolve => setTimeout(resolve, retryMs));
        }
      }
      continue;
    }

    // Non-retryable error
    throw new Error(`Groq API error ${status}: ${errBody.slice(0, 200)}`);
  }

  throw lastError ?? new Error('Groq definition failed after retries');
}

// ── Public API ──

/**
 * Generate a structured definition for a single word.
 */
export async function defineWord(
  apiKey: string,
  sourceText: string,
  alignedText: string,
  sourceLang: string,
  sentenceContext: string,
  sentenceTranslation: string,
): Promise<{ definition: WordDefinition; usage: GroqUsage }> {
  const userPrompt = `Word: "${sourceText}"
Aligned translation: "${alignedText}"
Sentence: "${sentenceContext}"
Translation: "${sentenceTranslation}"
Language: ${sourceLang}`;

  const { content, usage } = await callGroq(apiKey, WORD_SYSTEM, userPrompt);
  const definition = parseWordResponse(content);
  return { definition, usage };
}

/**
 * Generate a structured definition for a word with no alignment.
 */
export async function defineUnalignedWord(
  apiKey: string,
  sourceText: string,
  sourceLang: string,
  sentenceContext: string,
  sentenceTranslation: string,
): Promise<{ definition: WordDefinition; usage: GroqUsage }> {
  const userPrompt = `Word: "${sourceText}"
Sentence: "${sentenceContext}"
Translation: "${sentenceTranslation}"
Language: ${sourceLang}`;

  const { content, usage } = await callGroq(apiKey, UNALIGNED_WORD_SYSTEM, userPrompt);
  const definition = parseWordResponse(content);
  return { definition, usage };
}

/**
 * Generate a structured definition for a multi-word expression.
 */
export async function defineExpression(
  apiKey: string,
  sourceText: string,
  alignedText: string,
  sourceLang: string,
  sentenceContext: string,
  sentenceTranslation: string,
): Promise<{ definition: ExpressionDefinition; usage: GroqUsage }> {
  const userPrompt = `Expression: "${sourceText}"
Aligned words: "${alignedText}"
Sentence: "${sentenceContext}"
Translation: "${sentenceTranslation}"
Language: ${sourceLang}`;

  const { content, usage } = await callGroq(apiKey, EXPRESSION_SYSTEM, userPrompt);
  const definition = parseExpressionResponse(content);
  return { definition, usage };
}
