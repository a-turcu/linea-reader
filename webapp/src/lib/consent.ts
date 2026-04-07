const STORAGE_KEY = 'linea-analytics-consent'
const EVENT_NAME = 'linea:consent-changed'

export type ConsentStatus = 'accepted' | 'rejected' | null

export function getConsent(): ConsentStatus {
  if (typeof window === 'undefined') return null
  try {
    const value = localStorage.getItem(STORAGE_KEY)
    if (value === 'accepted' || value === 'rejected') return value
    return null
  } catch {
    return null
  }
}

export function setConsent(status: Exclude<ConsentStatus, null>): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(STORAGE_KEY, status)
    window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: status }))
  } catch {
    // localStorage unavailable — ignore
  }
}

export function onConsentChange(listener: (status: ConsentStatus) => void): () => void {
  if (typeof window === 'undefined') return () => {}
  const handler = (e: Event) => {
    const detail = (e as CustomEvent<ConsentStatus>).detail
    listener(detail)
  }
  window.addEventListener(EVENT_NAME, handler)
  return () => window.removeEventListener(EVENT_NAME, handler)
}
