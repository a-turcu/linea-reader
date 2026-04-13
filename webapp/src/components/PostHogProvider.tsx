'use client'

import { useEffect } from 'react'
import { initPostHog, identifyUser, resetUser, trackOnce } from '@/lib/analytics'
import { getConsent, onConsentChange } from '@/lib/consent'
import { createClient } from '@/lib/supabase/client'

export default function PostHogProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    const supabase = createClient()
    let consentAccepted = getConsent() === 'accepted'

    const SIGNUP_WINDOW_MS = 5 * 60 * 1000

    const identifyIfReady = async () => {
      if (!consentAccepted) return
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return
      identifyUser(user.id, user.email)
      const createdAt = user.created_at ? new Date(user.created_at).getTime() : 0
      const ageMs = Date.now() - createdAt
      if (createdAt && ageMs < SIGNUP_WINDOW_MS) {
        trackOnce('signup_completed', { secondsSinceCreated: Math.round(ageMs / 1000) })
      }
    }

    if (consentAccepted) {
      initPostHog()
      identifyIfReady()
    }

    const unsubscribeConsent = onConsentChange((status) => {
      consentAccepted = status === 'accepted'
      if (consentAccepted) {
        initPostHog()
        identifyIfReady()
      }
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        if (consentAccepted) resetUser()
        return
      }
      if (session?.user && consentAccepted) {
        identifyUser(session.user.id, session.user.email)
        const createdAt = session.user.created_at ? new Date(session.user.created_at).getTime() : 0
        const ageMs = Date.now() - createdAt
        if (createdAt && ageMs < SIGNUP_WINDOW_MS) {
          trackOnce('signup_completed', { secondsSinceCreated: Math.round(ageMs / 1000) })
        }
      }
    })

    return () => {
      unsubscribeConsent()
      subscription.unsubscribe()
    }
  }, [])

  return <>{children}</>
}
