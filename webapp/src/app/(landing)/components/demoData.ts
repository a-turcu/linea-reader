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
          tokens: ['We', 'hadden', 'kunnen', 'gaan', 'lopen,', 'maar', 'het', 'was', 'een', 'warme', 'avond', 'en', 'het', 'restaurant', 'was', 'niet', 'ver.'],
        },
        translation: {
          text: 'We could have walked, but it was a warm evening and the restaurant was not far.',
          tokens: ['We', 'could', 'have', 'walked,', 'but', 'it', 'was', 'a', 'warm', 'evening', 'and', 'the', 'restaurant', 'was', 'not', 'far.'],
        },
        alignments: {
          0: [0], 1: [1, 2], 2: [1, 2], 3: [3], 4: [3], 5: [4], 6: [5], 7: [6],
          8: [7], 9: [8], 10: [9], 11: [10], 12: [11], 13: [12], 14: [13], 15: [14], 16: [15],
        },
      },
    ],
  },
  {
    code: 'it',
    name: 'Italian',
    flag: 'it',
    bookTitle: 'Io non ho paura',
    bookAuthor: 'Niccolò Ammaniti',
    paragraphs: [
      {
        source: {
          text: 'Stavo correndo attraverso il grano e il sole mi batteva sulla testa come un martello.',
          tokens: ['Stavo', 'correndo', 'attraverso', 'il', 'grano', 'e', 'il', 'sole', 'mi', 'batteva', 'sulla', 'testa', 'come', 'un', 'martello.'],
        },
        translation: {
          text: 'I was running through the wheat and the sun beat down on my head like a hammer.',
          tokens: ['I', 'was', 'running', 'through', 'the', 'wheat', 'and', 'the', 'sun', 'beat', 'down', 'on', 'my', 'head', 'like', 'a', 'hammer.'],
        },
        alignments: {
          0: [0, 1],     // Stavo -> I was
          1: [2],        // correndo -> running
          2: [3],        // attraverso -> through
          3: [4],        // il -> the
          4: [5],        // grano -> wheat
          5: [6],        // e -> and
          6: [7],        // il -> the
          7: [8],        // sole -> sun
          8: [12],       // mi -> my
          9: [9, 10],    // batteva -> beat down
          10: [11],      // sulla -> on
          11: [13],      // testa -> head
          12: [14],      // come -> like
          13: [15],      // un -> a
          14: [16],      // martello -> hammer
        },
      },
    ],
  },
  {
    code: 'fr',
    name: 'French',
    flag: 'fr',
    bookTitle: 'Le Petit Prince',
    bookAuthor: 'Antoine de Saint-Exupéry',
    paragraphs: [
      {
        source: {
          text: "On ne voit bien qu'avec le cœur, l'essentiel est invisible pour les yeux.",
          tokens: ['On', 'ne', 'voit', 'bien', "qu'avec", 'le', 'cœur,', "l'essentiel", 'est', 'invisible', 'pour', 'les', 'yeux.'],
        },
        translation: {
          text: 'One sees clearly only with the heart, what is essential is invisible to the eyes.',
          tokens: ['One', 'sees', 'clearly', 'only', 'with', 'the', 'heart,', 'what', 'is', 'essential', 'is', 'invisible', 'to', 'the', 'eyes.'],
        },
        alignments: {
          0: [0],        // On -> One
          1: [3],        // ne -> only (part of ne...que)
          2: [1],        // voit -> sees
          3: [2],        // bien -> clearly
          4: [4, 5],     // qu'avec -> with the (only with)
          5: [5],        // le -> the
          6: [6],        // cœur -> heart
          7: [7, 8, 9],  // l'essentiel -> what is essential
          8: [10],       // est -> is
          9: [11],       // invisible -> invisible
          10: [12],      // pour -> to
          11: [13],      // les -> the
          12: [14],      // yeux -> eyes
        },
      },
    ],
  },
  {
    code: 'de',
    name: 'German',
    flag: 'de',
    bookTitle: 'Die unendliche Geschichte',
    bookAuthor: 'Michael Ende',
    paragraphs: [
      {
        source: {
          text: 'Es war einmal ein Junge, der hieß Bastian Balthasar Bux, und er war alles andere als ein Held.',
          tokens: ['Es', 'war', 'einmal', 'ein', 'Junge,', 'der', 'hieß', 'Bastian', 'Balthasar', 'Bux,', 'und', 'er', 'war', 'alles', 'andere', 'als', 'ein', 'Held.'],
        },
        translation: {
          text: 'Once upon a time there was a boy called Bastian Balthasar Bux, and he was anything but a hero.',
          tokens: ['Once', 'upon', 'a', 'time', 'there', 'was', 'a', 'boy', 'called', 'Bastian', 'Balthasar', 'Bux,', 'and', 'he', 'was', 'anything', 'but', 'a', 'hero.'],
        },
        alignments: {
          0: [4],        // Es -> there
          1: [5],        // war -> was
          2: [0, 1, 2, 3], // einmal -> Once upon a time
          3: [6],        // ein -> a
          4: [7],        // Junge -> boy
          5: [8],        // der -> called (relative pronoun)
          6: [8],        // hieß -> called
          7: [9],        // Bastian -> Bastian
          8: [10],       // Balthasar -> Balthasar
          9: [11],       // Bux -> Bux
          10: [12],      // und -> and
          11: [13],      // er -> he
          12: [14],      // war -> was
          13: [15],      // alles -> anything
          14: [16],      // andere -> but
          15: [16],      // als -> but
          16: [17],      // ein -> a
          17: [18],      // Held -> hero
        },
      },
    ],
  },
  {
    code: 'es',
    name: 'Spanish',
    flag: 'es',
    bookTitle: 'Cien años de soledad',
    bookAuthor: 'Gabriel García Márquez',
    paragraphs: [
      {
        source: {
          text: 'Muchos años después, frente al pelotón de fusilamiento, el coronel Aureliano Buendía había de recordar aquella tarde remota en que su padre lo llevó a conocer el hielo.',
          tokens: ['Muchos', 'años', 'después,', 'frente', 'al', 'pelotón', 'de', 'fusilamiento,', 'el', 'coronel', 'Aureliano', 'Buendía', 'había', 'de', 'recordar', 'aquella', 'tarde', 'remota', 'en', 'que', 'su', 'padre', 'lo', 'llevó', 'a', 'conocer', 'el', 'hielo.'],
        },
        translation: {
          text: 'Many years later, facing the firing squad, Colonel Aureliano Buendía was to remember that distant afternoon when his father took him to discover ice.',
          tokens: ['Many', 'years', 'later,', 'facing', 'the', 'firing', 'squad,', 'Colonel', 'Aureliano', 'Buendía', 'was', 'to', 'remember', 'that', 'distant', 'afternoon', 'when', 'his', 'father', 'took', 'him', 'to', 'discover', 'ice.'],
        },
        alignments: {
          0: [0],        // Muchos -> Many
          1: [1],        // años -> years
          2: [2],        // después -> later
          3: [3],        // frente -> facing
          4: [4],        // al -> the
          5: [5, 6],     // pelotón -> firing squad
          6: [5],        // de -> firing (part of pelotón de fusilamiento)
          7: [5, 6],     // fusilamiento -> firing squad
          8: [7],        // el -> Colonel (article before title)
          9: [7],        // coronel -> Colonel
          10: [8],       // Aureliano -> Aureliano
          11: [9],       // Buendía -> Buendía
          12: [10],      // había -> was
          13: [11],      // de -> to
          14: [12],      // recordar -> remember
          15: [13],      // aquella -> that
          16: [15],      // tarde -> afternoon
          17: [14],      // remota -> distant
          18: [16],      // en -> when
          19: [16],      // que -> when
          20: [17],      // su -> his
          21: [18],      // padre -> father
          22: [20],      // lo -> him
          23: [19],      // llevó -> took
          24: [21],      // a -> to
          25: [22],      // conocer -> discover
          26: [23],      // el -> ice (article)
          27: [23],      // hielo -> ice
        },
      },
    ],
  },
];
