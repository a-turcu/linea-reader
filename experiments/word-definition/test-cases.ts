/**
 * Test cases derived from gold-set.json in the expression-detection experiment.
 * Each case has a source sentence, English translation, and mock alignment data
 * for the word/expression we want to define.
 */

export interface TestCase {
  id: string;
  type: 'word' | 'expression';
  /** The word or expression to define */
  target: string;
  /** What the alignment shows as the English equivalent */
  alignedTranslation: string;
  /** Full source sentence */
  sentence: string;
  /** Full English translation of the sentence */
  sentenceTranslation: string;
  lang: string;
  /** Why this is an interesting test case */
  note: string;
}

export const TEST_CASES: TestCase[] = [
  // === SINGLE WORDS ===
  {
    id: 'word-01',
    type: 'word',
    target: 'mot',
    alignedTranslation: 'have to',
    sentence: 'Dan mot je je beurt afwachten, zei de moeder.',
    sentenceTranslation: 'Then you have to wait your turn, said the mother.',
    lang: 'nl',
    note: 'Dialectal form of "moet" — non-obvious alignment',
  },
  {
    id: 'word-02',
    type: 'word',
    target: 'vlammetje',
    alignedTranslation: 'flicker',
    sentence: 'Met een vlammetje hoop ter grootte van een glimworm liep Michiel naar huis.',
    sentenceTranslation: 'With a flicker of hope the size of a glowworm, Michiel walked home.',
    lang: 'nl',
    note: 'Diminutive (vlam → vlammetje) — alignment loses the diminutive nuance',
  },
  {
    id: 'word-03',
    type: 'word',
    target: 'bewondering',
    alignedTranslation: 'admiration',
    sentence: 'De commandant begon, al zijn bewondering voor de adel ten spijt, uit zijn humeur te raken.',
    sentenceTranslation: 'The commander began, despite all his admiration for the nobility, to lose his temper.',
    lang: 'nl',
    note: 'Straightforward alignment — should NOT produce a NOTE',
  },
  {
    id: 'word-04',
    type: 'word',
    target: 'glimworm',
    alignedTranslation: 'glowworm',
    sentence: 'Met een vlammetje hoop ter grootte van een glimworm liep Michiel naar huis.',
    sentenceTranslation: 'With a flicker of hope the size of a glowworm, Michiel walked home.',
    lang: 'nl',
    note: 'Compound word (glim + worm) — cognate with English, straightforward',
  },
  {
    id: 'word-05',
    type: 'word',
    target: 'trouwens',
    alignedTranslation: 'besides',
    sentence: 'Erica heeft niks verraden. Ze is er trouwens pas later bijgekomen.',
    sentenceTranslation: 'Erica didn\'t betray anything. She only joined later, besides.',
    lang: 'nl',
    note: 'Discourse marker — has subtleties beyond "besides"',
  },
  {
    id: 'word-06',
    type: 'word',
    target: 'geeneens',
    alignedTranslation: 'not even',
    sentence: 'Weet je dan geeneens dat ze Bertus gisteren weggehaald hebben?',
    sentenceTranslation: 'Don\'t you even know that they took Bertus away yesterday?',
    lang: 'nl',
    note: 'Informal contraction of "geen eens" — non-standard Dutch',
  },

  // === EXPRESSIONS ===
  {
    id: 'expr-01',
    type: 'expression',
    target: 'ten spijt',
    alignedTranslation: 'despite',
    sentence: 'De commandant begon, al zijn bewondering voor de adel ten spijt, uit zijn humeur te raken.',
    sentenceTranslation: 'The commander began, despite all his admiration for the nobility, to lose his temper.',
    lang: 'nl',
    note: 'Formal phrasal construction — postpositional (follows the noun)',
  },
  {
    id: 'expr-02',
    type: 'expression',
    target: 'uit zijn humeur te raken',
    alignedTranslation: 'to lose his temper',
    sentence: 'De commandant begon, al zijn bewondering voor de adel ten spijt, uit zijn humeur te raken.',
    sentenceTranslation: 'The commander began, despite all his admiration for the nobility, to lose his temper.',
    lang: 'nl',
    note: 'Idiom with variable possessive (zijn/haar/mijn humeur)',
  },
  {
    id: 'expr-03',
    type: 'expression',
    target: 'heen en weer',
    alignedTranslation: 'back and forth',
    sentence: 'Erica ging op een omgekeerde, verroeste emmer zitten. Michiel bleef heen en weer lopen.',
    sentenceTranslation: 'Erica sat down on an overturned, rusty bucket. Michiel kept walking back and forth.',
    lang: 'nl',
    note: 'Common collocation — good alignment already exists',
  },
  {
    id: 'expr-04',
    type: 'expression',
    target: 'te woord staan',
    alignedTranslation: 'to see',
    sentence: 'De commandant had haar niet te woord willen staan.',
    sentenceTranslation: 'The commander had refused to see her.',
    lang: 'nl',
    note: 'Idiom where alignment ("to see") misses the full meaning ("to speak to / receive someone")',
  },
  {
    id: 'expr-05',
    type: 'expression',
    target: 'wat er over is',
    alignedTranslation: 'what is left',
    sentence: 'Hij haalt de vier stukken brief uit wat er over is van de enveloppe.',
    sentenceTranslation: 'He takes the four pieces of the letter from what is left of the envelope.',
    lang: 'nl',
    note: 'Semi-transparent idiom — individual words partially map but the construction is idiomatic',
  },
  {
    id: 'expr-06',
    type: 'expression',
    target: 'ter grootte van',
    alignedTranslation: 'the size of',
    sentence: 'Met een vlammetje hoop ter grootte van een glimworm liep Michiel naar huis.',
    sentenceTranslation: 'With a flicker of hope the size of a glowworm, Michiel walked home.',
    lang: 'nl',
    note: 'Formal phrasal construction — archaic "ter" preposition',
  },
];
