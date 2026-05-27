import type { TestCase } from './types';

/**
 * 15 test cases across 5 languages, specifically targeting scenarios where
 * literal/tense-matched translation produces unnatural English.
 *
 * Design: each case has a word + source sentence that triggers a structural
 * tension between L2 grammar and natural English expression.
 */
export const dataset: TestCase[] = [
  // ── Dutch ──
  {
    id: 'nl-01',
    word: 'gegeten',
    sentence: 'Ik heb gisteren een appel gegeten.',
    sourceLang: 'nl',
    notes:
      'Present perfect ("heb gegeten") → English prefers simple past with "gisteren" (yesterday). Literal: "I have eaten an apple yesterday." Natural: "I ate an apple yesterday."',
  },
  {
    id: 'nl-02',
    word: 'opbellen',
    sentence: 'Zij belde haar moeder op.',
    sourceLang: 'nl',
    surface: 'belde...op',
    notes:
      'Separable verb "opbellen" split across sentence. Literal "She called her mother up." Natural: "She called her mother." Up-particle is redundant in English.',
  },
  {
    id: 'nl-03',
    word: 'zou',
    sentence: 'Ik zou naar huis gaan als ik moe was.',
    sourceLang: 'nl',
    surface: 'zou gaan',
    construction: 'zou gaan',
    notes:
      'Conditional "zou gaan" → English "would go". Word order difference: Dutch clusters modals at end. CLOZE_EN should blank just "would go" or "would ___".',
  },
  {
    id: 'nl-04',
    word: 'stond',
    sentence: 'Er stond een man voor de deur.',
    sourceLang: 'nl',
    notes:
      '"Er" existential construction. "Er stond" → "There stood" (literal) vs "There was a man standing" (natural). The verb "stond" needs idiomatic rendering.',
  },
  {
    id: 'nl-05',
    word: 'gelezen',
    sentence: 'Hij had het boek al gelezen voordat de film uitkwam.',
    sourceLang: 'nl',
    surface: 'had gelezen',
    construction: 'had gelezen',
    notes:
      'Past perfect "had gelezen". English: "He had already read the book." Dutch word order puts "had" early and "gelezen" at end — CLOZE_EN must reorder naturally.',
  },

  // ── Italian ──
  {
    id: 'it-01',
    word: 'mangiato',
    sentence: 'Ho mangiato la pizza ieri sera.',
    sourceLang: 'it',
    surface: 'Ho mangiato',
    construction: 'Ho mangiato',
    notes:
      'Passato prossimo ("ho mangiato") with "ieri sera" (last night). Natural English: "I ate pizza last night." Tense-matched: "I have eaten pizza last night" (ungrammatical in English).',
  },
  {
    id: 'it-02',
    word: 'svegliato',
    sentence: 'Mi sono svegliato alle sette stamattina.',
    sourceLang: 'it',
    surface: 'Mi sono svegliato',
    construction: 'Mi sono svegliato',
    notes:
      'Reflexive passato prossimo. "Mi sono svegliato" → "I woke up" (2 English words). Literal: "I have woken myself up" (4 words, unnatural).',
  },
  {
    id: 'it-03',
    word: 'leggendo',
    sentence: 'Sto leggendo un libro molto interessante.',
    sourceLang: 'it',
    surface: 'Sto leggendo',
    notes:
      'Stare + gerund ("sto leggendo") = present continuous. Literal: "I stay reading" (word-by-word). Natural: "I am reading" or "I\'m reading."',
  },

  // ── French ──
  {
    id: 'fr-01',
    word: 'visité',
    sentence: 'J\'ai visité Paris l\'année dernière.',
    sourceLang: 'fr',
    surface: 'ai visité',
    notes:
      'Passé composé ("ai visité") with specific past time ("l\'année dernière"). English prefers simple past: "I visited Paris last year." Tense-matched error: "I have visited Paris last year."',
  },
  {
    id: 'fr-02',
    word: 'acheter',
    sentence: 'Je vais acheter du pain pour ce soir.',
    sourceLang: 'fr',
    surface: 'vais acheter',
    notes:
      'Futur proche ("aller + infinitive"). "Je vais acheter" → "I\'m going to buy" (natural) or "I go to buy" (literal word-by-word). The blank should be the whole "going to buy" or just the main verb.',
  },
  {
    id: 'fr-03',
    word: 'étais',
    sentence: 'Quand j\'étais petit, j\'allais souvent à la plage.',
    sourceLang: 'fr',
    surface: 'étais',
    notes:
      'Imparfait "étais" → "was" but English prefers "was little" over "was small" for age. Also "j\'allais" (imperfect, used to go) — testing if the translation correctly captures habitual past.',
  },

  // ── German ──
  {
    id: 'de-01',
    word: 'gesehen',
    sentence: 'Ich habe ihn gestern im Park gesehen.',
    sourceLang: 'de',
    surface: 'habe gesehen',
    notes:
      'Perfekt ("habe gesehen") with "gestern" (yesterday). English prefers simple past: "I saw him yesterday." Tense-matched: "I have seen him yesterday" — wrong in English. German SOV in subordinate also tests word order.',
  },
  {
    id: 'de-02',
    word: 'aufstehen',
    sentence: 'Ich stehe jeden Tag um sechs Uhr auf.',
    sourceLang: 'de',
    surface: 'stehe...auf',
    notes:
      'Separable verb "aufstehen". "stehe...auf" → "get up." Literal: "I stand every day at six o\'clock up." Natural: "I get up at six o\'clock every day."',
  },
  {
    id: 'de-03',
    word: 'muss',
    sentence: 'Ich muss jetzt gehen, sonst komme ich zu spät.',
    sourceLang: 'de',
    notes:
      'Modal verb "müssen". "Ich muss gehen" → "I have to go" (natural) vs "I must go" (stiffer). Tests whether the translation picks the colloquial equivalent.',
  },

  // ── Spanish ──
  {
    id: 'es-01',
    word: 'desayunado',
    sentence: 'Hoy he desayunado muy temprano.',
    sourceLang: 'es',
    surface: 'he desayunado',
    notes:
      'Present perfect ("he desayunado") with "hoy" (today). Spanish uses perfect for today\'s events. Natural English: "I had breakfast very early today." Tense-matched: "I have breakfasted very early today" (stilted).',
  },
  {
    id: 'es-02',
    word: 'compraré',
    sentence: 'Mañana compraré un regalo para mi hermana.',
    sourceLang: 'es',
    surface: 'compraré',
    notes:
      'Simple future ("compraré") → English prefers "I\'ll buy" (contracted future) or "I\'m going to buy" over "I will buy." Tests whether the CLOZE_EN uses natural future forms.',
  },
];
