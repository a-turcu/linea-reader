export interface DefineRequest {
  sourceText: string;
  alignedText: string;
  sourceLang: string;
  type: 'word' | 'expression';
  sentenceContext: string;
  sentenceTranslation: string;
}

export interface DefinitionExample {
  source: string;
  translation: string;
}

export interface WordDefinition {
  type: 'word';
  partOfSpeech: string;
  note: string | null;
  examples: DefinitionExample[];
  synonyms: string[];
}

export interface ExpressionDefinition {
  type: 'expression';
  meaning: string;
  examples: DefinitionExample[];
  similarExpressions: string[];
}

export type Definition = WordDefinition | ExpressionDefinition;
