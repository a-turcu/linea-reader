'use server'

import { createClient } from '@/lib/supabase/server'
import { getDailyUsage, DEFAULT_DAILY_LIMIT } from '@/lib/quota'
import { db } from './drizzle'
import { userPreferences } from './schema'
import { eq } from 'drizzle-orm'

async function getAuthenticatedUser() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Not authenticated')
  return user
}

export async function hasUnlimitedAccess(userId: string): Promise<boolean> {
  const [prefs] = await db.select({ role: userPreferences.role })
    .from(userPreferences)
    .where(eq(userPreferences.userId, userId))
  return prefs?.role === 'dev'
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
