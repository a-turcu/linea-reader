import { describe, it, expect } from 'vitest'
import { FREE_MONTHLY_LIMIT, DEFAULT_MONTHLY_LIMIT, getQuotaKey } from '../quota'

describe('quota', () => {
  it('has a free tier limit of 50 pages', () => {
    expect(FREE_MONTHLY_LIMIT).toBe(50)
    expect(DEFAULT_MONTHLY_LIMIT).toBe(FREE_MONTHLY_LIMIT)
  })

  it('generates correct quota key format', () => {
    const key = getQuotaKey('user-123', new Date('2026-02-22'))
    expect(key).toBe('quota:user-123:2026-02')
  })

  it('generates quota key for different months', () => {
    const jan = getQuotaKey('user-123', new Date('2026-01-15'))
    const feb = getQuotaKey('user-123', new Date('2026-02-01'))
    expect(jan).toBe('quota:user-123:2026-01')
    expect(feb).toBe('quota:user-123:2026-02')
    expect(jan).not.toBe(feb)
  })
})
