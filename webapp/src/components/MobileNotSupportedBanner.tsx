'use client'

import { useEffect, useState } from 'react'
import { FiX } from 'react-icons/fi'

const STORAGE_KEY = 'linea-mobile-banner-dismissed'

export default function MobileNotSupportedBanner() {
  const [show, setShow] = useState(false)

  useEffect(() => {
    if (typeof window === 'undefined') return
    try {
      if (localStorage.getItem(STORAGE_KEY) === '1') return
    } catch {
      // localStorage unavailable — proceed anyway
    }
    const mq = window.matchMedia('(hover: hover) and (pointer: fine)')
    // One-time external-platform read on mount; effect keeps SSR hydration safe
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!mq.matches) setShow(true)
  }, [])

  const dismiss = () => {
    setShow(false)
    try {
      localStorage.setItem(STORAGE_KEY, '1')
    } catch {
      // ignore
    }
  }

  if (!show) return null

  return (
    <div className="bg-primary/10 border-b border-primary/20 px-4 py-2.5 text-center text-xs text-primary font-sans flex items-center justify-center gap-3">
      <span className="max-w-md leading-relaxed">
        Linea is built for desktop browsers right now. The reader needs a mouse for word lookups. Mobile is on the roadmap — best to come back on a laptop or PC.
      </span>
      <button
        onClick={dismiss}
        className="flex-none p-1 rounded hover:bg-primary/15 transition-colors"
        title="Dismiss"
        aria-label="Dismiss"
      >
        <FiX className="w-3.5 h-3.5" />
      </button>
    </div>
  )
}
