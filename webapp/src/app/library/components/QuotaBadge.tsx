'use client'

interface QuotaBadgeProps {
  used: number
  limit: number
  isPro: boolean
  isDev?: boolean
}

export default function QuotaBadge({ used, limit, isPro, isDev }: QuotaBadgeProps) {
  if (isDev) {
    return (
      <span className="badge badge-sm badge-warning gap-1 translate-y-0.5 font-[family-name:var(--font-literata)]">
        Dev
      </span>
    )
  }

  if (isPro) {
    return (
      <span className="badge badge-sm badge-success gap-1 translate-y-0.5 font-[family-name:var(--font-literata)]">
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
      title={`${used} of ${limit} pages translated this month (tester)`}
    >
      Tester &middot; {used}/{limit} pages
    </span>
  )
}
