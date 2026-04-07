import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { parseTranslationResponse, mapSentencesToParagraphs, findUncoveredText } from '../translation/groqTranslate'

describe('parseTranslationResponse', () => {
  it('parses pipe-delimited lines', () => {
    const raw = '1. Ik eet brood. ||| I eat bread.\n2. Het is lekker. ||| It is tasty.';
    const result = parseTranslationResponse(raw);
    expect(result).toEqual([
      { original: 'Ik eet brood.', translation: 'I eat bread.' },
      { original: 'Het is lekker.', translation: 'It is tasty.' },
    ]);
  })

  it('handles quotes in text without breaking', () => {
    const raw = '1. "Waar ga je heen?" vroeg ze. ||| "Where are you going?" she asked.';
    const result = parseTranslationResponse(raw);
    expect(result).toHaveLength(1);
    expect(result[0].original).toBe('"Waar ga je heen?" vroeg ze.');
  })

  it('handles guillemets', () => {
    const raw = '1. «Bonjour» dit-il. ||| "Hello" he said.';
    const result = parseTranslationResponse(raw);
    expect(result).toHaveLength(1);
    expect(result[0].original).toBe('«Bonjour» dit-il.');
  })

  it('handles em-dashes in Spanish dialogue', () => {
    const raw = '1. —¿Adónde vas? —preguntó ella. ||| "Where are you going?" she asked.';
    const result = parseTranslationResponse(raw);
    expect(result).toHaveLength(1);
    expect(result[0].original).toBe('—¿Adónde vas? —preguntó ella.');
  })

  it('skips blank lines', () => {
    const raw = '1. Hello. ||| Hola.\n\n2. World. ||| Mundo.';
    const result = parseTranslationResponse(raw);
    expect(result).toHaveLength(2);
  })

  it('skips unparseable lines gracefully', () => {
    const raw = '1. Good line. ||| Bonne ligne.\nBAD LINE\n2. Also good. ||| Aussi bon.';
    const result = parseTranslationResponse(raw);
    expect(result).toHaveLength(2);
  })

  it('returns empty array for empty input', () => {
    expect(parseTranslationResponse('')).toEqual([]);
  })
})

describe('mapSentencesToParagraphs', () => {
  it('maps sentences to single paragraph', () => {
    const paragraphs = [{ index: 0, text: 'Ik eet brood. Het is lekker.' }];
    const sentences = [
      { original: 'Ik eet brood.', translation: 'I eat bread.' },
      { original: 'Het is lekker.', translation: 'It is tasty.' },
    ];
    const result = mapSentencesToParagraphs(sentences, paragraphs);
    expect(result.get(0)!.sentences).toHaveLength(2);
  })

  it('maps sentences across multiple paragraphs', () => {
    const paragraphs = [
      { index: 0, text: 'Zin een.' },
      { index: 1, text: 'Zin twee.' },
    ];
    const sentences = [
      { original: 'Zin een.', translation: 'Sentence one.' },
      { original: 'Zin twee.', translation: 'Sentence two.' },
    ];
    const result = mapSentencesToParagraphs(sentences, paragraphs);
    expect(result.get(0)!.sentences).toHaveLength(1);
    expect(result.get(1)!.sentences).toHaveLength(1);
  })

  it('handles paragraph with multiple sentences', () => {
    const paragraphs = [
      { index: 0, text: 'Eerste. Tweede.' },
      { index: 1, text: 'Derde.' },
    ];
    const sentences = [
      { original: 'Eerste.', translation: 'First.' },
      { original: 'Tweede.', translation: 'Second.' },
      { original: 'Derde.', translation: 'Third.' },
    ];
    const result = mapSentencesToParagraphs(sentences, paragraphs);
    expect(result.get(0)!.sentences).toHaveLength(2);
    expect(result.get(1)!.sentences).toHaveLength(1);
  })

  it('handles quote-normalized matching', () => {
    // Source has curly quotes, LLM returns straight quotes
    const paragraphs = [{ index: 0, text: '\u201CHallo\u201D zei hij.' }];
    const sentences = [
      { original: '"Hallo" zei hij.', translation: '"Hello" he said.' },
    ];
    const result = mapSentencesToParagraphs(sentences, paragraphs);
    expect(result.get(0)!.sentences).toHaveLength(1);
  })
})

describe('findUncoveredText', () => {
  it('detects a gap in the middle of a paragraph', () => {
    const gaps = findUncoveredText('Eerste zin. Missing content. Derde zin.', ['Eerste zin.', 'Derde zin.'])
    expect(gaps).toEqual(['Missing content.'])
  })

  it('returns empty array when fully covered', () => {
    const gaps = findUncoveredText('Only one sentence.', ['Only one sentence.'])
    expect(gaps).toEqual([])
  })

  it('detects multiple disjoint gaps', () => {
    const gaps = findUncoveredText('First. Gap one. Second. Gap two. Third.', ['First.', 'Second.', 'Third.'])
    expect(gaps).toHaveLength(2)
    expect(gaps[0]).toBe('Gap one.')
    expect(gaps[1]).toBe('Gap two.')
  })

  it('filters gaps shorter than 4 characters', () => {
    const gaps = findUncoveredText('First. X. Second.', ['First.', 'Second.'])
    expect(gaps).toEqual([])
  })

  it('filters gaps with no word characters', () => {
    const gaps = findUncoveredText('First. ... Second.', ['First.', 'Second.'])
    expect(gaps).toEqual([])
  })

  it('normalizes quotes when matching', () => {
    const gaps = findUncoveredText('\u201CHallo\u201D zei hij.', ['"Hallo" zei hij.'])
    expect(gaps).toEqual([])
  })

  it('handles repeated sentences by advancing search position', () => {
    const gaps = findUncoveredText('Ja. Ja.', ['Ja.', 'Ja.'])
    expect(gaps).toEqual([])
  })
})

describe('translateWithGroq validation', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.stubEnv('GROQ_API_KEY', 'test-key')
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
  })

  it('retries missing sentences (coverage gaps)', async () => {
    let callCount = 0
    vi.stubGlobal('fetch', vi.fn(async () => {
      callCount++
      if (callCount === 1) {
        // First call: LLM skips second sentence entirely
        return new Response(JSON.stringify({
          choices: [{ message: { content: '1. Ik eet brood. ||| I eat bread.' } }]
        }), { status: 200 })
      }
      // Retry: translate the gap
      return new Response(JSON.stringify({
        choices: [{ message: { content: '1. Het is lekker. ||| It is tasty.' } }]
      }), { status: 200 })
    }))

    const { translateWithGroq } = await import('../translation/groqTranslate')
    const promise = translateWithGroq('Ik eet brood. Het is lekker.', 'nl', 'en')
    await vi.runAllTimersAsync()
    const result = await promise
    expect(result.sentences).toHaveLength(2)
    expect(result.sentences[1].translation).toBe('It is tasty.')
  })

  it('returns partial results with warnings when retries exhausted', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => {
      // Always return only the first sentence
      return new Response(JSON.stringify({
        choices: [{ message: { content: '1. Ik eet brood. ||| I eat bread.' } }]
      }), { status: 200 })
    }))

    const { translateWithGroq } = await import('../translation/groqTranslate')
    const promise = translateWithGroq('Ik eet brood. Het is lekker.', 'nl', 'en')
    await vi.runAllTimersAsync()
    const result = await promise
    expect(result.sentences.length).toBeGreaterThanOrEqual(1)
    expect(result.sentences[0].translation).toBe('I eat bread.')
    expect(result.warnings).toBeDefined()
    expect(result.warnings!.length).toBeGreaterThan(0)
  })

  it('handles multi-paragraph text with gaps in different paragraphs', async () => {
    let callCount = 0
    vi.stubGlobal('fetch', vi.fn(async () => {
      callCount++
      if (callCount === 1) {
        return new Response(JSON.stringify({
          choices: [{ message: { content: '1. Eerste zin. ||| First sentence.' } }]
        }), { status: 200 })
      }
      return new Response(JSON.stringify({
        choices: [{ message: { content: '1. Tweede zin. ||| Second sentence.' } }]
      }), { status: 200 })
    }))

    const { translateWithGroq } = await import('../translation/groqTranslate')
    const promise = translateWithGroq('Eerste zin.\n\nTweede zin.', 'nl', 'en')
    await vi.runAllTimersAsync()
    const result = await promise
    expect(result.sentences).toHaveLength(2)
  })
})

describe('callGroqTranslate retry', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.stubEnv('GROQ_API_KEY', 'test-key')
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
  })

  it('retries on 429 and succeeds', async () => {
    let callCount = 0
    vi.stubGlobal('fetch', vi.fn(async () => {
      callCount++
      if (callCount <= 2) {
        return new Response('rate limited', { status: 429, headers: {} })
      }
      return new Response(JSON.stringify({
        choices: [{ message: { content: '1. Hallo. ||| Hello.' } }]
      }), { status: 200 })
    }))

    const { callGroqTranslate } = await import('../translation/groqTranslate')
    const promise = callGroqTranslate('Hallo.', 'nl', 'en')
    // Advance timers past all backoff delays
    await vi.runAllTimersAsync()
    const result = await promise
    expect(result.content).toBe('1. Hallo. ||| Hello.')
    expect(callCount).toBe(3)
  })

  it('throws after exhausting retries', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => {
      return new Response('rate limited', { status: 429, headers: {} })
    }))

    const { callGroqTranslate } = await import('../translation/groqTranslate')
    const promise = callGroqTranslate('Hallo.', 'nl', 'en')
    // Attach rejection handler immediately so Node doesn't flag it as unhandled
    const caught = promise.catch((e: Error) => e)
    await vi.runAllTimersAsync()
    const err = await caught
    expect(err).toBeInstanceOf(Error)
    expect((err as Error).message).toMatch(/Groq/)
  })
})
