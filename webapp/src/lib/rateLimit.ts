import { Ratelimit } from '@upstash/ratelimit'
import { Redis } from '@upstash/redis'
import { db } from '@/lib/db/drizzle'
import { userPreferences } from '@/lib/db/schema'
import { eq } from 'drizzle-orm'

const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL!,
  token: process.env.UPSTASH_REDIS_REST_TOKEN!,
})

// Per-user rate limit: 20 translation requests per minute
const _translationRateLimit = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(20, '1 m'),
  prefix: 'ratelimit:translate',
})

// Dev users bypass rate limiting
export const translationRateLimit = {
  async limit(userId: string) {
    const [prefs] = await db.select({ role: userPreferences.role })
      .from(userPreferences).where(eq(userPreferences.userId, userId))
    if (prefs?.role === 'dev') {
      return { success: true, remaining: 999, reset: 0 }
    }
    return _translationRateLimit.limit(userId)
  }
}

// IP-based rate limit: 60 requests per minute (general API protection)
export const ipRateLimit = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(60, '1 m'),
  prefix: 'ratelimit:ip',
})
