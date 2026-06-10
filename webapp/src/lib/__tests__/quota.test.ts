import { describe, it, expect } from 'vitest'
import { FREE_MONTHLY_WORD_LIMIT, DEFAULT_MONTHLY_LIMIT, getMonthlyQuotaKey } from '../quota'

describe('quota', () => {
  it('has a free tier limit of 20 words per month', () => {
    expect(FREE_MONTHLY_WORD_LIMIT).toBe(20)
    expect(DEFAULT_MONTHLY_LIMIT).toBe(FREE_MONTHLY_WORD_LIMIT)
  })

  it('generates correct monthly quota key format', () => {
    const key = getMonthlyQuotaKey('user-123', new Date('2026-02-22'))
    expect(key).toBe('quota:monthly:user-123:2026-02')
  })

  it('generates quota key for different months', () => {
    const jan = getMonthlyQuotaKey('user-123', new Date('2026-01-15'))
    const feb = getMonthlyQuotaKey('user-123', new Date('2026-02-01'))
    expect(jan).toBe('quota:monthly:user-123:2026-01')
    expect(feb).toBe('quota:monthly:user-123:2026-02')
    expect(jan).not.toBe(feb)
  })
})
