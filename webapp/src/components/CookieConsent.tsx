'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { getConsent, setConsent } from '@/lib/consent'

export default function CookieConsent() {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    if (getConsent() === null) setVisible(true)
  }, [])

  if (!visible) return null

  const handleAccept = () => {
    setConsent('accepted')
    setVisible(false)
  }

  const handleReject = () => {
    setConsent('rejected')
    setVisible(false)
  }

  return (
    <div
      role="dialog"
      aria-live="polite"
      aria-label="Cookie consent"
      className="fixed inset-x-0 bottom-0 z-50 px-4 pb-4 pointer-events-none"
    >
      <div className="pointer-events-auto mx-auto max-w-3xl rounded-lg border border-base-content/10 bg-base-100 shadow-lg p-4 md:p-5 flex flex-col md:flex-row md:items-center gap-3 md:gap-5">
        <p className="font-sans text-sm text-base-content/80 flex-1">
          We use essential cookies to keep you signed in. With your permission, we&rsquo;d also
          like to use analytics cookies to understand how Linea is used and improve it. See our{' '}
          <Link href="/privacy" className="underline hover:text-base-content">
            privacy policy
          </Link>
          .
        </p>
        <div className="flex gap-2 shrink-0">
          <button
            type="button"
            onClick={handleReject}
            className="font-sans text-sm font-medium px-4 py-2 rounded-md border border-base-content/20 hover:bg-base-content/5 transition-colors"
          >
            Reject
          </button>
          <button
            type="button"
            onClick={handleAccept}
            className="font-sans text-sm font-medium px-4 py-2 rounded-md bg-primary text-primary-content hover:opacity-90 transition-opacity"
          >
            Accept
          </button>
        </div>
      </div>
    </div>
  )
}
