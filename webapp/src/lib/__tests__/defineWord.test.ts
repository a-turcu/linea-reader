import { describe, it, expect } from 'vitest'
import { parseWordResponse, parseExpressionResponse } from '../translation/defineWord'

describe('parseWordResponse', () => {
  it('parses complete word response with NOTE', () => {
    const raw = `LEMMA: moeten
PART_OF_SPEECH: verb
NOTE: "mot" is a dialectal form of "moet".
EXAMPLE_1: Je mot nu gaan slapen. ||| You have to go to sleep now.
EXAMPLE_2: Hij mot de deur dichtdoen. ||| He has to close the door.
SYNONYMS: dient te, verplicht zijn`

    const result = parseWordResponse(raw)
    expect(result).toEqual({
      type: 'word',
      lemma: 'moeten',
      translation: null,
      partOfSpeech: 'verb',
      note: '"mot" is a dialectal form of "moet".',
      examples: [
        { source: 'Je mot nu gaan slapen.', translation: 'You have to go to sleep now.' },
        { source: 'Hij mot de deur dichtdoen.', translation: 'He has to close the door.' },
      ],
      synonyms: ['dient te', 'verplicht zijn'],
    })
  })

  it('parses word response without NOTE', () => {
    const raw = `LEMMA: bewondering
PART_OF_SPEECH: noun
EXAMPLE_1: Zijn bewondering groeide. ||| His admiration grew.
EXAMPLE_2: Vol bewondering keek ze. ||| She looked with admiration.
SYNONYMS: verwondering, ontzag, respect`

    const result = parseWordResponse(raw)
    expect(result.lemma).toBe('bewondering')
    expect(result.note).toBeNull()
    expect(result.partOfSpeech).toBe('noun')
    expect(result.examples).toHaveLength(2)
    expect(result.synonyms).toEqual(['verwondering', 'ontzag', 'respect'])
  })

  it('handles partial response with missing synonyms and lemma', () => {
    const raw = `PART_OF_SPEECH: adj
EXAMPLE_1: Het is gezellig. ||| It is cozy.
EXAMPLE_2: Wat gezellig! ||| How cozy!`

    const result = parseWordResponse(raw)
    expect(result.lemma).toBeNull()
    expect(result.translation).toBeNull()
    expect(result.partOfSpeech).toBe('adj')
    expect(result.examples).toHaveLength(2)
    expect(result.synonyms).toEqual([])
  })

  it('parses unaligned word response with TRANSLATION field', () => {
    const raw = `LEMMA: er
TRANSLATION: there
PART_OF_SPEECH: adv
NOTE: "er" is an expletive pronoun with no direct English equivalent. It was absorbed into the English translation of the verb phrase.
EXAMPLE_1: Er staan veel bomen in het park. ||| There are many trees in the park.
EXAMPLE_2: Er is niemand thuis. ||| There is nobody home.
SYNONYMS: daar, hier`

    const result = parseWordResponse(raw)
    expect(result.lemma).toBe('er')
    expect(result.translation).toBe('there')
    expect(result.partOfSpeech).toBe('adv')
    expect(result.note).toContain('expletive pronoun')
    expect(result.examples).toHaveLength(2)
    expect(result.synonyms).toEqual(['daar', 'hier'])
  })

  it('parses word response without LEMMA line', () => {
    const raw = `PART_OF_SPEECH: verb
NOTE: "mot" is a dialectal form of "moet".
EXAMPLE_1: Je mot nu gaan slapen. ||| You have to go to sleep now.
EXAMPLE_2: Hij mot de deur dichtdoen. ||| He has to close the door.
SYNONYMS: dient te, verplicht zijn`

    const result = parseWordResponse(raw)
    expect(result.lemma).toBeNull()
    expect(result.partOfSpeech).toBe('verb')
    expect(result.note).toBe('"mot" is a dialectal form of "moet".')
    expect(result.examples).toHaveLength(2)
    expect(result.synonyms).toEqual(['dient te', 'verplicht zijn'])
  })

  it('handles LLM markdown formatting in examples', () => {
    const raw = `LEMMA: moeten
PART_OF_SPEECH: verb
EXAMPLE_1: Hij **moet** komen. ||| He **must** come.
EXAMPLE_2: Ze moet gaan. ||| She must go.
SYNONYMS: dient, hoeft`

    const result = parseWordResponse(raw)
    expect(result.lemma).toBe('moeten')
    expect(result.examples[0].source).toBe('Hij moet komen.')
  })
})

describe('parseExpressionResponse', () => {
  it('parses complete expression response', () => {
    const raw = `CANONICAL_FORM: meewaaien met alle winden
MEANING: Describes someone who changes opinions depending on the situation. Usually negative, suggesting opportunism.
EXAMPLE_1: Je kunt hem niet vertrouwen, hij waait met alle winden mee. ||| You can't trust him; he blows with all winds.
EXAMPLE_2: Een goede leider waait niet met alle winden mee. ||| A good leader doesn't blow with all winds.
SIMILAR: to be a weather vane, to sit on the fence`

    const result = parseExpressionResponse(raw)
    expect(result).toEqual({
      type: 'expression',
      canonicalForm: 'meewaaien met alle winden',
      translation: null,
      meaning: 'Describes someone who changes opinions depending on the situation. Usually negative, suggesting opportunism.',
      examples: [
        { source: 'Je kunt hem niet vertrouwen, hij waait met alle winden mee.', translation: "You can't trust him; he blows with all winds." },
        { source: 'Een goede leider waait niet met alle winden mee.', translation: "A good leader doesn't blow with all winds." },
      ],
      similarExpressions: ['to be a weather vane', 'to sit on the fence'],
    })
  })

  it('handles multiline MEANING', () => {
    const raw = `CANONICAL_FORM: test expression
MEANING: First line of meaning.
Second line of meaning continues here.
EXAMPLE_1: Voorbeeld een. ||| Example one.
EXAMPLE_2: Voorbeeld twee. ||| Example two.
SIMILAR: expression one, expression two`

    const result = parseExpressionResponse(raw)
    expect(result.canonicalForm).toBe('test expression')
    expect(result.meaning).toBe('First line of meaning. Second line of meaning continues here.')
  })
})
