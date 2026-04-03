export interface DemoParagraph {
  source: { text: string; tokens: string[] };
  translation: { text: string; tokens: string[] };
  alignments: Record<number, number[]>;
}

export interface DemoLanguage {
  code: string;
  name: string;
  flag: string;
  bookTitle: string;
  bookAuthor: string;
  paragraphs: DemoParagraph[];
}

export const DEMO_LANGUAGES: DemoLanguage[] = [
  {
    code: 'nl',
    name: 'Dutch',
    flag: 'nl',
    bookTitle: 'Het Diner',
    bookAuthor: 'Herman Koch',
    paragraphs: [
      {
        source: {
          text: 'We hadden kunnen gaan lopen, maar het was een warme avond en het restaurant was niet ver.',
          tokens: ['We', 'hadden', 'kunnen', 'gaan', 'lopen', 'maar', 'het', 'was', 'een', 'warme', 'avond', 'en', 'het', 'restaurant', 'was', 'niet', 'ver'],
        },
        translation: {
          text: 'We could have walked, but it was a warm evening and the restaurant was not far.',
          tokens: ['We', 'could', 'have', 'walked', 'but', 'it', 'was', 'a', 'warm', 'evening', 'and', 'the', 'restaurant', 'was', 'not', 'far'],
        },
        alignments: {
          0: [0], 1: [1, 2], 2: [1, 2], 3: [3], 4: [3], 5: [4], 6: [5], 7: [6],
          8: [7], 9: [8], 10: [9], 11: [10], 12: [11], 13: [12], 14: [13], 15: [14], 16: [15],
        },
      },
      {
        source: {
          text: 'Serge en Babette liepen een paar passen voor ons uit.',
          tokens: ['Serge', 'en', 'Babette', 'liepen', 'een', 'paar', 'passen', 'voor', 'ons', 'uit'],
        },
        translation: {
          text: 'Serge and Babette walked a few steps ahead of us.',
          tokens: ['Serge', 'and', 'Babette', 'walked', 'a', 'few', 'steps', 'ahead', 'of', 'us'],
        },
        alignments: {
          0: [0], 1: [1], 2: [2], 3: [3], 4: [4], 5: [5], 6: [6], 7: [7, 8], 8: [9], 9: [7],
        },
      },
    ],
  },
  {
    code: 'it',
    name: 'Italian',
    flag: 'it',
    bookTitle: "L'amica geniale",
    bookAuthor: 'Elena Ferrante',
    paragraphs: [
      {
        source: {
          text: 'La mia amica si chiamava Lila e io ero sicura che non avrebbe mai fatto nulla di male.',
          tokens: ['La', 'mia', 'amica', 'si', 'chiamava', 'Lila', 'e', 'io', 'ero', 'sicura', 'che', 'non', 'avrebbe', 'mai', 'fatto', 'nulla', 'di', 'male'],
        },
        translation: {
          text: 'My friend was called Lila and I was certain she would never do anything bad.',
          tokens: ['My', 'friend', 'was', 'called', 'Lila', 'and', 'I', 'was', 'certain', 'she', 'would', 'never', 'do', 'anything', 'bad'],
        },
        alignments: {
          0: [0], 1: [0], 2: [1], 3: [2], 4: [3], 5: [4], 6: [5], 7: [6], 8: [7],
          9: [8], 10: [9], 11: [11], 12: [10], 13: [11], 14: [12], 15: [13], 16: [13], 17: [14],
        },
      },
      {
        source: {
          text: 'Ma era scomparsa senza lasciare traccia e io volevo dimenticarla.',
          tokens: ['Ma', 'era', 'scomparsa', 'senza', 'lasciare', 'traccia', 'e', 'io', 'volevo', 'dimenticarla'],
        },
        translation: {
          text: 'But she had disappeared without leaving a trace and I wanted to forget her.',
          tokens: ['But', 'she', 'had', 'disappeared', 'without', 'leaving', 'a', 'trace', 'and', 'I', 'wanted', 'to', 'forget', 'her'],
        },
        alignments: {
          0: [0], 1: [1, 2], 2: [3], 3: [4], 4: [5], 5: [6, 7], 6: [8], 7: [9], 8: [10], 9: [11, 12, 13],
        },
      },
    ],
  },
  {
    code: 'fr',
    name: 'French',
    flag: 'fr',
    bookTitle: "L'Étranger",
    bookAuthor: 'Albert Camus',
    paragraphs: [
      {
        source: {
          text: "Aujourd'hui, maman est morte. Ou peut-être hier, je ne sais pas.",
          tokens: ["Aujourd'hui", 'maman', 'est', 'morte', 'Ou', 'peut-être', 'hier', 'je', 'ne', 'sais', 'pas'],
        },
        translation: {
          text: "Today, mother died. Or maybe yesterday, I don't know.",
          tokens: ['Today', 'mother', 'died', 'Or', 'maybe', 'yesterday', 'I', "don't", 'know'],
        },
        alignments: {
          0: [0], 1: [1], 2: [2], 3: [2], 4: [3], 5: [4], 6: [5], 7: [6], 8: [7], 9: [8], 10: [7],
        },
      },
      {
        source: {
          text: "J'ai reçu un télégramme de l'asile: «Mère décédée.»",
          tokens: ["J'ai", 'reçu', 'un', 'télégramme', 'de', "l'asile", 'Mère', 'décédée'],
        },
        translation: {
          text: 'I received a telegram from the home: "Mother deceased."',
          tokens: ['I', 'received', 'a', 'telegram', 'from', 'the', 'home', 'Mother', 'deceased'],
        },
        alignments: {
          0: [0], 1: [1], 2: [2], 3: [3], 4: [4], 5: [5, 6], 6: [7], 7: [8],
        },
      },
    ],
  },
  {
    code: 'de',
    name: 'German',
    flag: 'de',
    bookTitle: 'Der Vorleser',
    bookAuthor: 'Bernhard Schlink',
    paragraphs: [
      {
        source: {
          text: 'Als ich fünfzehn war, hatte ich Gelbsucht. Die Krankheit begann im Herbst und endete im Frühling.',
          tokens: ['Als', 'ich', 'fünfzehn', 'war', 'hatte', 'ich', 'Gelbsucht', 'Die', 'Krankheit', 'begann', 'im', 'Herbst', 'und', 'endete', 'im', 'Frühling'],
        },
        translation: {
          text: 'When I was fifteen, I had jaundice. The illness began in autumn and ended in spring.',
          tokens: ['When', 'I', 'was', 'fifteen', 'I', 'had', 'jaundice', 'The', 'illness', 'began', 'in', 'autumn', 'and', 'ended', 'in', 'spring'],
        },
        alignments: {
          0: [0], 1: [1], 2: [3], 3: [2], 4: [5], 5: [4], 6: [6], 7: [7], 8: [8],
          9: [9], 10: [10], 11: [11], 12: [12], 13: [13], 14: [14], 15: [15],
        },
      },
      {
        source: {
          text: 'Ich lag wochenlang im Bett und las Bücher.',
          tokens: ['Ich', 'lag', 'wochenlang', 'im', 'Bett', 'und', 'las', 'Bücher'],
        },
        translation: {
          text: 'I lay in bed for weeks and read books.',
          tokens: ['I', 'lay', 'in', 'bed', 'for', 'weeks', 'and', 'read', 'books'],
        },
        alignments: {
          0: [0], 1: [1], 2: [4, 5], 3: [2], 4: [3], 5: [6], 6: [7], 7: [8],
        },
      },
    ],
  },
  {
    code: 'es',
    name: 'Spanish',
    flag: 'es',
    bookTitle: 'La sombra del viento',
    bookAuthor: 'Carlos Ruiz Zafón',
    paragraphs: [
      {
        source: {
          text: 'Todavía recuerdo aquel amanecer en que mi padre me llevó por primera vez a visitar el Cementerio de los Libros Olvidados.',
          tokens: ['Todavía', 'recuerdo', 'aquel', 'amanecer', 'en', 'que', 'mi', 'padre', 'me', 'llevó', 'por', 'primera', 'vez', 'a', 'visitar', 'el', 'Cementerio', 'de', 'los', 'Libros', 'Olvidados'],
        },
        translation: {
          text: 'I still remember that dawn when my father took me for the first time to visit the Cemetery of Forgotten Books.',
          tokens: ['I', 'still', 'remember', 'that', 'dawn', 'when', 'my', 'father', 'took', 'me', 'for', 'the', 'first', 'time', 'to', 'visit', 'the', 'Cemetery', 'of', 'Forgotten', 'Books'],
        },
        alignments: {
          0: [1], 1: [0, 2], 2: [3], 3: [4], 4: [5], 5: [5], 6: [6], 7: [7], 8: [9], 9: [8],
          10: [10], 11: [12], 12: [13], 13: [14], 14: [15], 15: [16], 16: [17], 17: [18], 18: [19], 19: [20], 20: [19],
        },
      },
      {
        source: {
          text: 'Yo era entonces un muchacho de diez años que languidecía en las sombras de una ciudad gris.',
          tokens: ['Yo', 'era', 'entonces', 'un', 'muchacho', 'de', 'diez', 'años', 'que', 'languidecía', 'en', 'las', 'sombras', 'de', 'una', 'ciudad', 'gris'],
        },
        translation: {
          text: 'I was then a boy of ten years who languished in the shadows of a grey city.',
          tokens: ['I', 'was', 'then', 'a', 'boy', 'of', 'ten', 'years', 'who', 'languished', 'in', 'the', 'shadows', 'of', 'a', 'grey', 'city'],
        },
        alignments: {
          0: [0], 1: [1], 2: [2], 3: [3], 4: [4], 5: [5], 6: [6], 7: [7], 8: [8],
          9: [9], 10: [10], 11: [11], 12: [12], 13: [13], 14: [14], 15: [16], 16: [15],
        },
      },
    ],
  },
];
