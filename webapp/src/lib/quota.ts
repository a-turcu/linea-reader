import { getRedis } from '@/lib/redis'

export const FREE_DAILY_WORD_LIMIT = 10
export const PRO_DAILY_LIMIT = Infinity
export const DEFAULT_DAILY_LIMIT = FREE_DAILY_WORD_LIMIT
const QUOTA_TTL_SECONDS = 2 * 24 * 60 * 60 // 48 hours (covers the day + grace)

export function getDailyQuotaKey(userId: string, date: Date = new Date()): string {
  const yyyy = date.getFullYear()
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  const dd = String(date.getDate()).padStart(2, '0')
  return `quota:daily:${userId}:${yyyy}-${mm}-${dd}`
}

export async function getDailyUsage(userId: string): Promise<number> {
  const key = getDailyQuotaKey(userId)
  const count = await getRedis().get<number>(key)
  return count ?? 0
}

export async function incrementDailyUsage(userId: string): Promise<number> {
  const redis = getRedis()
  const key = getDailyQuotaKey(userId)
  const pipeline = redis.pipeline()
  pipeline.incr(key)
  pipeline.expire(key, QUOTA_TTL_SECONDS, 'NX')
  const [newCount] = await pipeline.exec<[number]>()
  return newCount
}

export async function checkDailyQuota(userId: string, hasUnlimitedAccess: boolean): Promise<{
  allowed: boolean
  used: number
  limit: number
  remaining: number
}> {
  const used = await getDailyUsage(userId)
  if (hasUnlimitedAccess) {
    return { allowed: true, used, limit: Infinity, remaining: Infinity }
  }
  const remaining = Math.max(0, DEFAULT_DAILY_LIMIT - used)
  return {
    allowed: used < DEFAULT_DAILY_LIMIT,
    used,
    limit: DEFAULT_DAILY_LIMIT,
    remaining,
  }
}
