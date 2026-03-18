// scripts/populate-lemma-redis.ts
//
// Usage: NODE_PATH=webapp/node_modules npx tsx scripts/populate-lemma-redis.ts
//
// Downloads spaCy lemma lookup JSONs and loads them into Upstash Redis.
// Each language becomes a Redis hash: lemma:nl, lemma:it, etc.
// Hash fields: inflected form → lemma (lowercased).
//
// Uses single HSET calls with many fields per batch to minimize Redis commands.

import { Redis } from '@upstash/redis';

const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL!,
  token: process.env.UPSTASH_REDIS_REST_TOKEN!,
});

const ALL_LANGUAGES = ['nl', 'it', 'fr', 'de', 'es'] as const;
// Pass language codes as args to upload only those, e.g.: npx tsx script.ts fr de es
const LANGUAGES = process.argv.length > 2
  ? process.argv.slice(2).filter(l => (ALL_LANGUAGES as readonly string[]).includes(l))
  : [...ALL_LANGUAGES];
const BASE_URL = 'https://raw.githubusercontent.com/explosion/spacy-lookups-data/master/spacy_lookups_data/data';

async function populateLanguage(lang: string) {
  const url = `${BASE_URL}/${lang}_lemma_lookup.json`;
  console.log(`Downloading ${lang}...`);

  const resp = await fetch(url);
  if (!resp.ok) throw new Error(`Failed to download ${lang}: ${resp.status}`);
  const dict: Record<string, string> = await resp.json();

  const entries = Object.entries(dict);
  console.log(`  ${entries.length} entries, uploading to Redis hash lemma:${lang}...`);

  // Batch many fields into a single HSET call to minimize Redis command count.
  // Each HSET with N fields counts as 1 command toward the Upstash daily limit.
  const BATCH_SIZE = 5000;
  for (let i = 0; i < entries.length; i += BATCH_SIZE) {
    const batch = entries.slice(i, i + BATCH_SIZE);
    const fields: Record<string, string> = {};
    for (const [inflected, value] of batch) {
      // spaCy dicts use either strings ("lopen") or arrays (["avoir"])
      const lemma = Array.isArray(value) ? value[0] : value;
      if (typeof lemma !== 'string') continue;
      fields[inflected.toLowerCase()] = lemma.toLowerCase();
    }
    if (Object.keys(fields).length === 0) continue;
    await redis.hset(`lemma:${lang}`, fields);

    if ((i / BATCH_SIZE) % 10 === 0) {
      console.log(`  ${Math.min(i + BATCH_SIZE, entries.length)}/${entries.length}`);
    }
  }

  console.log(`  ✓ ${lang} done`);
}

async function main() {
  for (const lang of LANGUAGES) {
    await populateLanguage(lang);
  }
  console.log('All languages populated.');
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
