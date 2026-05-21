'use server'

import { Redis } from '@upstash/redis'
import { createClient } from '@/lib/supabase/server'
import { getDailyUsage, DEFAULT_DAILY_LIMIT } from '@/lib/quota'
import { db } from './drizzle'
import { userPreferences } from './schema'
import { eq } from 'drizzle-orm'

const SUBSCRIPTION_CACHE_TTL = 300 // 5 minutes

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

async function getAuthenticatedUser() {
  const supabase = await createClient()
  const { data: { session } } = await supabase.auth.getSession()
  if (!session?.user) throw new Error('Not authenticated')
  return session.user
}

export async function hasUnlimitedAccess(userId: string): Promise<boolean> {
  const cacheKey = `subscription:unlimited:${userId}`
  try {
    const cached = await getRedis().get<boolean>(cacheKey)
    if (cached !== null) return cached
  } catch {
    // fall through to DB
  }

  const [prefs] = await db.select({ role: userPreferences.role })
    .from(userPreferences)
    .where(eq(userPreferences.userId, userId))
  const result = prefs?.role === 'dev'

  try {
    await getRedis().set(cacheKey, result, { ex: SUBSCRIPTION_CACHE_TTL })
  } catch {
    // best-effort
  }

  return result
}

export async function getWordLookupQuota(): Promise<{
  used: number
  limit: number
  remaining: number
  isDev: boolean
}> {
  const user = await getAuthenticatedUser()
  const [prefs] = await db.select({ role: userPreferences.role })
    .from(userPreferences)
    .where(eq(userPreferences.userId, user.id))
  const isDev = prefs?.role === 'dev'
  const used = await getDailyUsage(user.id)

  if (isDev) {
    return { used, limit: Infinity, remaining: Infinity, isDev: true }
  }

  return {
    used,
    limit: DEFAULT_DAILY_LIMIT,
    remaining: Math.max(0, DEFAULT_DAILY_LIMIT - used),
    isDev: false,
  }
}
