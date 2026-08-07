// Downloads spaCy lemma lookup JSONs into src/data/lemmas/{lang}.json.
// Usage: node scripts/download-lemmas.mjs
import { writeFile, mkdir } from 'node:fs/promises';

const ALL_LANGUAGES = ['nl', 'it', 'fr', 'de', 'es'];
const BASE_URL = 'https://raw.githubusercontent.com/explosion/spacy-lookups-data/master/spacy_lookups_data/data';

for (const lang of ALL_LANGUAGES) {
  const url = `${BASE_URL}/${lang}_lemma_lookup.json`;
  console.log(`Downloading ${lang}...`);
  const resp = await fetch(url);
  if (!resp.ok) throw new Error(`Failed to download ${lang}: ${resp.status}`);
  const dict = await resp.json();
  const normalized = {};
  for (const [inflected, value] of Object.entries(dict)) {
    const lemma = Array.isArray(value) ? value[0] : value;
    if (typeof lemma !== 'string') continue;
    normalized[inflected.toLowerCase()] = lemma.toLowerCase();
  }
  await mkdir('src/data/lemmas', { recursive: true });
  await writeFile(`src/data/lemmas/${lang}.json`, JSON.stringify(normalized));
  console.log(`  ${Object.keys(normalized).length} entries → ${lang}.json`);
}
console.log('Done.');