import { getRedis } from '@/lib/redis'

export const FREE_MONTHLY_WORD_LIMIT = 20
export const PRO_MONTHLY_LIMIT = Infinity
export const DEFAULT_MONTHLY_LIMIT = FREE_MONTHLY_WORD_LIMIT
const QUOTA_TTL_SECONDS = 32 * 24 * 60 * 60 // 32 days (covers the month + grace)

export function getMonthlyQuotaKey(userId: string, date: Date = new Date()): string {
  const yyyy = date.getFullYear()
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  return `quota:monthly:${userId}:${yyyy}-${mm}`
}

export async function getMonthlyUsage(userId: string): Promise<number> {
  const key = getMonthlyQuotaKey(userId)
  const count = await getRedis().get<number>(key)
  return count ?? 0
}

export async function incrementMonthlyUsage(userId: string): Promise<number> {
  const redis = getRedis()
  const key = getMonthlyQuotaKey(userId)
  const pipeline = redis.pipeline()
  pipeline.incr(key)
  pipeline.expire(key, QUOTA_TTL_SECONDS, 'NX')
  const [newCount] = await pipeline.exec<[number]>()
  return newCount
}

export async function checkMonthlyQuota(userId: string, hasUnlimitedAccess: boolean): Promise<{
  allowed: boolean
  used: number
  limit: number
  remaining: number
}> {
  const used = await getMonthlyUsage(userId)
  if (hasUnlimitedAccess) {
    return { allowed: true, used, limit: Infinity, remaining: Infinity }
  }
  const remaining = Math.max(0, DEFAULT_MONTHLY_LIMIT - used)
  return {
    allowed: used < DEFAULT_MONTHLY_LIMIT,
    used,
    limit: DEFAULT_MONTHLY_LIMIT,
    remaining,
  }
}
