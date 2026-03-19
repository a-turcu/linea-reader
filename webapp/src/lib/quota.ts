import { Redis } from '@upstash/redis'

// Free tier limit (for future use when tester period ends)
// export const FREE_MONTHLY_LIMIT = 50
export const TESTER_MONTHLY_LIMIT = 100
export const DEFAULT_MONTHLY_LIMIT = TESTER_MONTHLY_LIMIT
const QUOTA_TTL_SECONDS = 45 * 24 * 60 * 60 // 45 days

// Lazy-init to avoid config errors when importing pure functions in tests
let _redis: Redis | null = null
function getRedis(): Redis {
  if (!_redis) {
    _redis = new Redis({
      url: process.env.UPSTASH_REDIS_REST_URL!,
      token: process.env.UPSTASH_REDIS_REST_TOKEN!,
    })
  }
  return _redis
}

export function getQuotaKey(userId: string, date: Date = new Date()): string {
  const yyyy = date.getFullYear()
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  return `quota:${userId}:${yyyy}-${mm}`
}

/** Get current usage count for this month */
export async function getUsage(userId: string): Promise<number> {
  const key = getQuotaKey(userId)
  const count = await getRedis().get<number>(key)
  return count ?? 0
}

/** Increment usage by N pages. Returns new total. */
export async function incrementUsage(userId: string, pages: number = 1): Promise<number> {
  const redis = getRedis()
  const key = getQuotaKey(userId)
  const pipeline = redis.pipeline()
  pipeline.incrby(key, pages)
  pipeline.expire(key, QUOTA_TTL_SECONDS, 'NX') // NX = only set TTL if none exists
  const [newCount] = await pipeline.exec<[number, number]>()
  return newCount
}

/** Check if user can translate (has quota remaining or active subscription) */
export async function checkQuota(userId: string, hasActiveSubscription: boolean): Promise<{
  allowed: boolean
  used: number
  limit: number
  remaining: number
}> {
  const used = await getUsage(userId)
  if (hasActiveSubscription) {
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
