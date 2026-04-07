'use client'

import { useEffect } from 'react'
import { initPostHog } from '@/lib/analytics'
import { getConsent, onConsentChange } from '@/lib/consent'

export default function PostHogProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    if (getConsent() === 'accepted') {
      initPostHog()
    }
    const unsubscribe = onConsentChange((status) => {
      if (status === 'accepted') initPostHog()
    })
    return unsubscribe
  }, [])
  return <>{children}</>
}
