import { tokenize } from './tokenizer';
import type { TestCase } from './types';

function tc(
  name: string,
  source: string,
  translation: string,
  sourceLang: string,
  notes?: string,
): TestCase {
  return {
    name,
    source,
    translation,
    srcTokens: tokenize(source),
    tgtTokens: tokenize(translation),
    sourceLang,
    notes,
  };
}

export const testCases: TestCase[] = [
  // ── Simple 1:1 ──
  tc(
    'Simple 1:1',
    'Ik eet brood.',
    'I eat bread.',
    'nl',
    'Direct word-for-word mapping',
  ),

  // ── Many-to-one: Dutch compound verb ──
  tc(
    'Compound past tense',
    'Ik heb een boek gelezen.',
    'I have read a book.',
    'nl',
    '"heb...gelezen" maps to "have read" (split auxiliary + participle)',
  ),

  // ── One-to-many: compound word ──
  tc(
    'Compound word split',
    'De fietsenstalling was vol.',
    'The bicycle parking area was full.',
    'nl',
    '"fietsenstalling" → "bicycle parking area" (1-to-3)',
  ),

  // ── Separable verb ──
  tc(
    'Separable verb',
    'Ik bel je morgen op.',
    'I will call you tomorrow.',
    'nl',
    '"bel...op" = "opbellen" → "call" (separated prefix, many-to-one)',
  ),

  // ── Word order change ──
  tc(
    'Word order inversion',
    'Gisteren heb ik een film gezien.',
    'Yesterday I watched a movie.',
    'nl',
    'Dutch V2 inversion: "heb...gezien" → "watched", reordered subject',
  ),

  // ── Idiom (Dutch) ──
  tc(
    'Dutch idiom',
    'Hij stak de hand in eigen boezem.',
    'He looked at his own faults.',
    'nl',
    'Idiom: "de hand in eigen boezem steken" → no word-level mapping possible for most words',
  ),

  // ── Dutch: er/there construction ──
  tc(
    'Er construction',
    'Er stond een man voor de deur.',
    'There was a man standing at the door.',
    'nl',
    '"er" → "there", "stond" → "was standing", word order shift',
  ),

  // ── Italian: passato prossimo ──
  tc(
    'Italian past tense',
    'Ho mangiato una mela.',
    'I ate an apple.',
    'it',
    '"Ho mangiato" → "ate" (2-to-1), no subject pronoun in Italian',
  ),

  // ── Italian: reflexive + clitics ──
  tc(
    'Italian reflexive',
    'Mi sono svegliato presto stamattina.',
    'I woke up early this morning.',
    'it',
    '"Mi sono svegliato" → "I woke up" (clitic + auxiliary + participle)',
  ),

  // ── Italian idiom ──
  tc(
    'Italian idiom',
    'Non vedo l\'ora di partire.',
    'I can\'t wait to leave.',
    'it',
    '"Non vedo l\'ora" → "I can\'t wait" (idiom, no direct word mapping)',
  ),

  // ── Real literary Dutch (Oorlogswinter style) ──
  tc(
    'Literary Dutch (long)',
    'Michiel had er al lang over nagedacht hoe hij het beste kon helpen, maar hij wist het nog steeds niet.',
    'Michiel had been thinking for a long time about how he could best help, but he still didn\'t know.',
    'nl',
    'Complex sentence with reordering, split verb "nagedacht", negation "nog steeds niet" → "still didn\'t"',
  ),

  // ── Many-to-many with articles ──
  tc(
    'Article + preposition contraction',
    'Ik ga naar het station.',
    'I\'m going to the station.',
    'nl',
    '"ga" → "\'m going", "naar het" → "to the"',
  ),

  // ── Unaligned words (expletive/filler) ──
  tc(
    'Filler words',
    'Nou, dat weet ik eigenlijk niet.',
    'Well, I don\'t actually know that.',
    'nl',
    '"nou" → "well", "eigenlijk" → "actually", heavy reordering',
  ),

  // ── Italian: double negation ──
  tc(
    'Italian double negation',
    'Non ho visto nessuno.',
    'I didn\'t see anyone.',
    'it',
    '"Non...nessuno" → "didn\'t...anyone", "ho visto" → "see"',
  ),

  // ── Possessive construction change ──
  tc(
    'Possessive restructuring',
    'Het boek van mijn vader lag op tafel.',
    'My father\'s book was on the table.',
    'nl',
    '"het boek van mijn vader" → "my father\'s book" (complete restructure)',
  ),
];
