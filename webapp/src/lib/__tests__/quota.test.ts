import { describe, it, expect } from 'vitest'
import { FREE_DAILY_WORD_LIMIT, DEFAULT_DAILY_LIMIT, getDailyQuotaKey } from '../quota'

describe('quota', () => {
  it('has a free tier limit of 10 words per day', () => {
    expect(FREE_DAILY_WORD_LIMIT).toBe(10)
    expect(DEFAULT_DAILY_LIMIT).toBe(FREE_DAILY_WORD_LIMIT)
  })

  it('generates correct daily quota key format', () => {
    const key = getDailyQuotaKey('user-123', new Date('2026-02-22'))
    expect(key).toBe('quota:daily:user-123:2026-02-22')
  })

  it('generates quota key for different days', () => {
    const jan = getDailyQuotaKey('user-123', new Date('2026-01-15'))
    const feb = getDailyQuotaKey('user-123', new Date('2026-02-01'))
    expect(jan).toBe('quota:daily:user-123:2026-01-15')
    expect(feb).toBe('quota:daily:user-123:2026-02-01')
    expect(jan).not.toBe(feb)
  })
})
