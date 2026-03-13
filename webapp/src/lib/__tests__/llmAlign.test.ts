import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

describe('alignSentencesBatch validation', () => {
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

  it('retries sentences with empty alignment results', async () => {
    let callCount = 0
    vi.stubGlobal('fetch', vi.fn(async () => {
      callCount++
      if (callCount === 1) {
        return new Response(JSON.stringify({
          choices: [{ message: { content: '0 -> 0\n1 -> 1' } }]
        }), { status: 200 })
      }
      if (callCount === 2) {
        return new Response(JSON.stringify({
          choices: [{ message: { content: 'no alignments possible' } }]
        }), { status: 200 })
      }
      return new Response(JSON.stringify({
        choices: [{ message: { content: '0 -> 0\n1 -> 1' } }]
      }), { status: 200 })
    }))

    const { alignSentencesBatch } = await import('../translation/llmAlign')
    const promise = alignSentencesBatch('test-key', [
      { srcTokens: ['Ik', 'eet'], tgtTokens: ['I', 'eat'], sourceLang: 'nl' },
      { srcTokens: ['Het', 'is'], tgtTokens: ['It', 'is'], sourceLang: 'nl' },
    ])
    await vi.runAllTimersAsync()
    const results = await promise

    expect(results[0].alignment.fwd.length).toBeGreaterThan(0)
    expect(results[1].alignment.fwd.length).toBeGreaterThan(0)
  })

  it('returns warnings when alignment retries are exhausted', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => {
      return new Response(JSON.stringify({
        choices: [{ message: { content: 'nothing here' } }]
      }), { status: 200 })
    }))

    const { alignSentencesBatch } = await import('../translation/llmAlign')
    const promise = alignSentencesBatch('test-key', [
      { srcTokens: ['Ik', 'eet'], tgtTokens: ['I', 'eat'], sourceLang: 'nl' },
    ])
    await vi.runAllTimersAsync()
    const results = await promise

    expect(results[0].alignment.fwd).toEqual([])
    expect(results[0].warnings).toBeDefined()
    expect(results[0].warnings!.length).toBeGreaterThan(0)
  })
})
