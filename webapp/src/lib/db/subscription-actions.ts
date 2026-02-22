'use server'

import { createClient } from '@/lib/supabase/server'
import { getUsage, FREE_MONTHLY_LIMIT } from '@/lib/quota'
import { db } from './drizzle'
import { subscriptions } from './schema'
import { eq } from 'drizzle-orm'

async function getAuthenticatedUser() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Not authenticated')
  return user
}

/** Check if user has an active Pro subscription */
export async function hasActiveSubscription(userId: string): Promise<boolean> {
  const result = await db.select({ status: subscriptions.status })
    .from(subscriptions)
    .where(eq(subscriptions.userId, userId))
    .limit(1)
  return result.length > 0 && result[0].status === 'active'
}

/** Get current quota status for the authenticated user */
export async function getTranslationQuota(): Promise<{
  used: number
  limit: number
  remaining: number
  isPro: boolean
}> {
  const user = await getAuthenticatedUser()
  const isPro = await hasActiveSubscription(user.id)
  const used = await getUsage(user.id)

  if (isPro) {
    return { used, limit: Infinity, remaining: Infinity, isPro: true }
  }

  return {
    used,
    limit: FREE_MONTHLY_LIMIT,
    remaining: Math.max(0, FREE_MONTHLY_LIMIT - used),
    isPro: false,
  }
}
