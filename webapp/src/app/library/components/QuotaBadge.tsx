'use client'

interface QuotaBadgeProps {
  used: number
  limit: number
  tier: 'free' | 'pro' | 'dev'
}

export default function QuotaBadge({ used, limit, tier }: QuotaBadgeProps) {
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
        title="Pro: unlimited words today"
      >
        Pro
      </span>
    )
  }

  const percentage = Math.round((used / limit) * 100)
  const isNearLimit = percentage >= 80
  const isAtLimit = used >= limit

  return (
    <span
      className={`badge badge-sm gap-1 font-[family-name:var(--font-literata)] ${
        isAtLimit ? 'badge-error' : isNearLimit ? 'badge-warning' : 'badge-info'
      }`}
      title={`${used} of ${limit} words looked up today`}
    >
      {used}/{limit} words
    </span>
  )
}
