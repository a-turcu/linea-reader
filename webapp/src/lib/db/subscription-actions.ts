'use server'

import { Redis } from '@upstash/redis'
import { createClient } from '@/lib/supabase/server'
import { getMonthlyUsage, DEFAULT_MONTHLY_LIMIT } from '@/lib/quota'
import { db } from './drizzle'
import { userPreferences, subscriptions } from './schema'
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
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Not authenticated')
  return user
}

export async function hasUnlimitedAccess(userId: string): Promise<boolean> {
  const cacheKey = `subscription:unlimited:${userId}`
  try {
    const cached = await getRedis().get<boolean>(cacheKey)
    if (cached !== null) return cached
  } catch {
    // fall through to DB
  }

  const [prefs, sub] = await Promise.all([
    db.select({ role: userPreferences.role })
      .from(userPreferences)
      .where(eq(userPreferences.userId, userId)),
    db.select({ status: subscriptions.status, currentPeriodEnd: subscriptions.currentPeriodEnd })
      .from(subscriptions)
      .where(eq(subscriptions.userId, userId)),
  ])
  const isDev = prefs?.[0]?.role === 'dev'
  const subData = sub?.[0]
  const hasActiveSub = subData?.status === 'active' && (!subData.currentPeriodEnd || subData.currentPeriodEnd > new Date())

  const result = isDev || hasActiveSub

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
  tier: 'free' | 'pro' | 'dev'
}> {
  const user = await getAuthenticatedUser()
  const [prefs, sub] = await Promise.all([
    db.select({ role: userPreferences.role })
      .from(userPreferences)
      .where(eq(userPreferences.userId, user.id)),
    db.select({ status: subscriptions.status, currentPeriodEnd: subscriptions.currentPeriodEnd })
      .from(subscriptions)
      .where(eq(subscriptions.userId, user.id)),
  ])
  const isDev = prefs?.[0]?.role === 'dev'
  const subData = sub?.[0]
  const isPro = subData?.status === 'active' && (!subData.currentPeriodEnd || subData.currentPeriodEnd > new Date())
  const used = await getMonthlyUsage(user.id)

  if (isDev) {
    return { used, limit: Infinity, remaining: Infinity, tier: 'dev' }
  }

  if (isPro) {
    return { used, limit: Infinity, remaining: Infinity, tier: 'pro' }
  }

  return {
    used,
    limit: DEFAULT_MONTHLY_LIMIT,
    remaining: Math.max(0, DEFAULT_MONTHLY_LIMIT - used),
    tier: 'free',
  }
}

export async function createCheckoutUrl(): Promise<string> {
  const user = await getAuthenticatedUser()
  const { lemonSqueezySetup, createCheckout } = await import('@lemonsqueezy/lemonsqueezy.js')

  lemonSqueezySetup({ apiKey: process.env.LEMONSQUEEZY_API_KEY! })

  const storeId = Number(process.env.LEMONSQUEEZY_STORE_ID)
  const variantId = Number(process.env.LEMONSQUEEZY_VARIANT_ID)
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'

  const { data, error } = await createCheckout(storeId, variantId, {
    checkoutData: {
      custom: { user_id: user.id },
    },
    productOptions: {
      redirectUrl: `${appUrl}/library`,
    },
  })

  if (error) {
    console.error('Failed to create checkout:', error)
    throw new Error('Failed to create checkout URL')
  }

  return data.data.attributes.url
}
