/**
 * LLM sentence splitting test via Groq API.
 * Asks the LLM to identify sentence boundaries in text.
 *
 * Usage:
 *   GROQ_API_KEY=... node llm_split.mjs
 */

import { readFileSync, writeFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const testTexts = JSON.parse(readFileSync(join(__dirname, 'test-texts.json'), 'utf-8'));

const GROQ_API_KEY = process.env.GROQ_API_KEY;
if (!GROQ_API_KEY) {
  console.error('Set GROQ_API_KEY environment variable');
  process.exit(1);
}

const LANG_NAMES = { nl: 'Dutch', it: 'Italian', de: 'German', fr: 'French', es: 'Spanish' };

const SYSTEM_PROMPT = `You are a sentence boundary detector. Given a text, split it into individual sentences.

RULES:
- Return each sentence on its own numbered line
- Preserve the EXACT original text — do not translate, modify, or correct anything
- Keep dialogue attribution with the quoted speech (e.g. "Where are you going?" she asked. = ONE sentence)
- Abbreviations like Dr., Prof., Mr., Mrs., Sr., Sra., Dott., etc. are NOT sentence boundaries
- Ellipsis (...) mid-sentence is NOT a sentence boundary
- Headings/titles are single sentences even if they contain periods (e.g. "Chapter 3. The Journey" = ONE sentence)

Output format:
1. [exact sentence]
2. [exact sentence]`;

async function callGroq(text, lang) {
  const langName = LANG_NAMES[lang] || lang;
  const userPrompt = `Split this ${langName} text into sentences. Return each sentence exactly as it appears:\n\n${text}`;

  const resp = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${GROQ_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'llama-3.3-70b-versatile',
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: userPrompt },
      ],
      temperature: 0.1,
      max_completion_tokens: 4096,
    }),
  });

  if (!resp.ok) {
    const err = await resp.text();
    throw new Error(`Groq API error ${resp.status}: ${err}`);
  }

  const data = await resp.json();
  const content = data.choices[0].message.content;

  // Parse numbered lines: "1. sentence text"
  const sentences = content
    .split('\n')
    .map(line => line.replace(/^\d+\.\s*/, '').trim())
    .filter(line => line.length > 0);

  return sentences;
}

// Rate limit: small delay between calls
function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function main() {
  const results = {};
  let callCount = 0;

  for (const [lang, texts] of Object.entries(testTexts)) {
    results[lang] = {};
    console.error(`Processing ${LANG_NAMES[lang]}...`);

    for (const [testName, text] of Object.entries(texts)) {
      if (testName === 'titles') {
        results[lang][testName] = {};
        for (const title of text) {
          if (callCount > 0) await delay(500);
          try {
            results[lang][testName][title] = await callGroq(title, lang);
            callCount++;
          } catch (e) {
            console.error(`  Error on ${lang}/${testName}/${title}: ${e.message}`);
            results[lang][testName][title] = [`ERROR: ${e.message}`];
          }
        }
      } else {
        if (callCount > 0) await delay(500);
        try {
          results[lang][testName] = await callGroq(text, lang);
          callCount++;
        } catch (e) {
          console.error(`  Error on ${lang}/${testName}: ${e.message}`);
          results[lang][testName] = [`ERROR: ${e.message}`];
        }
      }
    }
  }

  console.error(`\nDone. ${callCount} API calls made.`);
  // Write to file instead of stdout (stdout has progress)
  writeFileSync(join(__dirname, 'llm-results.json'), JSON.stringify(results, null, 2));
  console.error('Results written to llm-results.json');
}

main().catch(e => {
  console.error(e);
  process.exit(1);
});
