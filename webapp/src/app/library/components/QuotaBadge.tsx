'use client'

import { useState } from 'react'
import { createCheckoutUrl } from '@/lib/db/subscription-actions'

interface QuotaBadgeProps {
  used: number
  limit: number
  tier: 'free' | 'pro' | 'dev'
}

export default function QuotaBadge({ used, limit, tier }: QuotaBadgeProps) {
  const [showUpgrade, setShowUpgrade] = useState(false)
  const [loading, setLoading] = useState(false)

  if (tier === 'dev') {
    return (
      <span className="badge badge-sm badge-warning gap-1 translate-y-0.5 font-[family-name:var(--font-literata)]">
        Dev
      </span>
    )
  }

  if (tier === 'pro') {
    return (
      <span
        className="badge badge-sm badge-success gap-1 font-[family-name:var(--font-literata)]"
        title="Pro: unlimited word lookups"
      >
        Pro
      </span>
    )
  }

  const percentage = Math.round((used / limit) * 100)
  const isNearLimit = percentage >= 80
  const isAtLimit = used >= limit

  const handleUpgrade = async () => {
    setLoading(true)
    try {
      const url = await createCheckoutUrl()
      window.location.href = url
    } catch (e) {
      console.error('Upgrade failed:', e)
      setLoading(false)
      setShowUpgrade(false)
    }
  }

  return (
    <>
      <button
        onClick={() => setShowUpgrade(true)}
        className={`badge badge-sm gap-1 font-[family-name:var(--font-literata)] cursor-pointer border-none ${
          isAtLimit ? 'badge-error' : isNearLimit ? 'badge-warning' : 'badge-info'
        }`}
        title={`${used} of ${limit} words looked up this month`}
      >
        {used}/{limit} words
      </button>

      {showUpgrade && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={() => setShowUpgrade(false)}>
          <div
            className="card bg-base-100 shadow-xl max-w-sm mx-4 p-6"
            onClick={e => e.stopPropagation()}
          >
            <h3 className="text-lg font-bold mb-2">
              {isAtLimit ? 'You\'ve hit your limit' : 'Upgrade to Pro'}
            </h3>
            <p className="text-base-content/60 text-sm mb-4">
              {isAtLimit
                ? `You've used all ${limit} words this month. Upgrade to Pro for unlimited word lookups.`
                : `You've used ${used} of ${limit} words this month. Get unlimited lookups for €5/month.`}
            </p>
            <div className="flex gap-2">
              <button
                className="btn btn-primary btn-sm flex-1"
                onClick={handleUpgrade}
                disabled={loading}
              >
                {loading ? <span className="loading loading-spinner loading-sm" /> : 'Upgrade — €5/mo'}
              </button>
              <button
                className="btn btn-ghost btn-sm"
                onClick={() => setShowUpgrade(false)}
              >
                Maybe later
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
