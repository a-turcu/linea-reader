import { describe, it, expect } from 'vitest'
import { tokenize } from '../translation/tokenizer'

describe('tokenize', () => {
  it('splits basic words', () => {
    expect(tokenize('Ik eet brood')).toEqual(['Ik', 'eet', 'brood'])
  })

  it('handles punctuation between words', () => {
    expect(tokenize('Hallo, wereld!')).toEqual(['Hallo', 'wereld'])
  })

  it('preserves Dutch contractions', () => {
    // 's, 't, 'n are common Dutch contractions — keep leading apostrophe
    expect(tokenize("'s morgens ging 't regenen")).toEqual(["'s", 'morgens', 'ging', "'t", 'regenen'])
  })

  it('preserves internal apostrophes', () => {
    expect(tokenize("don't can't")).toEqual(["don't", "can't"])
  })

  it('strips surrounding quotes from words', () => {
    expect(tokenize('"hello" \'world\'')).toEqual(['hello', 'world'])
  })

  it('drops pure-quote tokens', () => {
    expect(tokenize('" \' "')).toEqual([])
  })

  it('handles hyphenated words', () => {
    expect(tokenize('well-known')).toEqual(['well-known'])
  })

  it('handles Unicode letters', () => {
    expect(tokenize('café résumé naïve')).toEqual(['café', 'résumé', 'naïve'])
  })

  it('handles German umlauts and ß', () => {
    expect(tokenize('Straße über Brücke')).toEqual(['Straße', 'über', 'Brücke'])
  })

  it('handles empty input', () => {
    expect(tokenize('')).toEqual([])
  })
})
