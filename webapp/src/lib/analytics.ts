import posthog from 'posthog-js'

let initialized = false

export function initPostHog() {
  if (initialized || typeof window === 'undefined') return
  const key = process.env.NEXT_PUBLIC_POSTHOG_KEY
  const host = process.env.NEXT_PUBLIC_POSTHOG_HOST
  if (!key) return
  posthog.init(key, {
    api_host: host || 'https://us.i.posthog.com',
    capture_pageview: true,
    capture_pageleave: true,
    persistence: 'localStorage',
  })
  initialized = true
}

export function trackEvent(event: string, properties?: Record<string, unknown>) {
  if (typeof window === 'undefined') return
  posthog.capture(event, properties)
}

export function identifyUser(userId: string, email?: string) {
  if (typeof window === 'undefined') return
  posthog.identify(userId, email ? { email } : undefined)
}

export function resetUser() {
  if (typeof window === 'undefined') return
  posthog.reset()
}

export function trackOnce(event: string, properties?: Record<string, unknown>) {
  if (typeof window === 'undefined') return
  const distinctId = posthog.get_distinct_id?.()
  if (!distinctId) return
  const key = `linea-event-fired-${event}-${distinctId}`
  try {
    if (localStorage.getItem(key) === '1') return
    localStorage.setItem(key, '1')
  } catch {
    return
  }
  trackEvent(event, properties)
}
