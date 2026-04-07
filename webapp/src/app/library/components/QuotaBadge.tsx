'use client'

interface QuotaBadgeProps {
  used: number
  limit: number
  isDev?: boolean
}

export default function QuotaBadge({ used, limit, isDev }: QuotaBadgeProps) {
  if (isDev) {
    return (
      <span className="badge badge-sm badge-warning gap-1 translate-y-0.5 font-[family-name:var(--font-literata)]">
        Dev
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
      title={`${used} of ${limit} pages translated this month (open beta)`}
    >
      Open Beta &middot; {used}/{limit} pages
    </span>
  )
}
