'use server'

import { createClient } from '@/lib/supabase/server'
import { getUsage, DEFAULT_MONTHLY_LIMIT } from '@/lib/quota'
import { lemonSqueezySetup, createCheckout } from '@lemonsqueezy/lemonsqueezy.js'
import { db } from './drizzle'
import { subscriptions, userPreferences } from './schema'
import { eq } from 'drizzle-orm'

async function getAuthenticatedUser() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Not authenticated')
  return user
}

/** Check if user has an active Pro subscription or dev role */
export async function hasActiveSubscription(userId: string): Promise<boolean> {
  const [sub] = await db.select({ status: subscriptions.status })
    .from(subscriptions)
    .where(eq(subscriptions.userId, userId))
    .limit(1)
  if (sub?.status === 'active') return true

  // Dev users get unlimited translations
  const [prefs] = await db.select({ role: userPreferences.role })
    .from(userPreferences)
    .where(eq(userPreferences.userId, userId))
  return prefs?.role === 'dev'
}

/** Get current quota status for the authenticated user */
export async function getTranslationQuota(): Promise<{
  used: number
  limit: number
  remaining: number
  isPro: boolean
  isDev: boolean
}> {
  const user = await getAuthenticatedUser()

  // Check dev role
  const [prefs] = await db.select({ role: userPreferences.role })
    .from(userPreferences)
    .where(eq(userPreferences.userId, user.id))
  const isDev = prefs?.role === 'dev'

  const isPro = isDev || await hasActiveSubscription(user.id)
  const used = await getUsage(user.id)

  if (isPro) {
    return { used, limit: Infinity, remaining: Infinity, isPro: true, isDev }
  }

  return {
    used,
    limit: DEFAULT_MONTHLY_LIMIT,
    remaining: Math.max(0, DEFAULT_MONTHLY_LIMIT - used),
    isPro: false,
    isDev,
  }
}

/** Create a Lemon Squeezy checkout URL for the Pro plan (not called from UI yet) */
export async function getCheckoutUrl(): Promise<string | null> {
  const apiKey = process.env.LEMONSQUEEZY_API_KEY
  const storeId = process.env.LEMONSQUEEZY_STORE_ID
  const variantId = process.env.LEMONSQUEEZY_VARIANT_ID

  if (!apiKey || !storeId || !variantId) {
    console.error('Lemon Squeezy env vars not configured')
    return null
  }

  lemonSqueezySetup({ apiKey })

  const user = await getAuthenticatedUser()

  const checkout = await createCheckout(storeId, Number(variantId), {
    checkoutData: {
      email: user.email ?? undefined,
      custom: {
        user_id: user.id,
      },
    },
    productOptions: {
      redirectUrl: `${process.env.NEXT_PUBLIC_APP_URL ?? ''}/library`,
      receiptButtonText: 'Back to Library',
      receiptThankYouNote: 'Thank you for upgrading to Pro!',
    },
  })

  return checkout.data?.data.attributes.url ?? null
}
