'use client'

interface QuotaBadgeProps {
  used: number
  limit: number
  isPro: boolean
}

export default function QuotaBadge({ used, limit, isPro }: QuotaBadgeProps) {
  if (isPro) {
    return (
      <span className="badge badge-sm badge-success gap-1 translate-y-0.5 font-sora">
        Pro
      </span>
    )
  }

  const percentage = Math.round((used / limit) * 100)
  const isNearLimit = percentage >= 80
  const isAtLimit = used >= limit

  return (
    <span className="inline-flex items-center gap-2 translate-y-0.5">
      <span className="badge badge-sm gap-1 font-sora bg-base-300 text-base-content border-base-300">
        Tester
      </span>
      <span
        className={`text-xs ${
          isAtLimit
            ? 'text-error'
            : isNearLimit
              ? 'text-warning'
              : 'text-base-content/60'
        }`}
        title={`${used} of ${limit} pages translated this month`}
      >
        <span className="tabular-nums">{used}</span>
        <span className="text-base-content/40 mx-px">/</span>
        <span className="tabular-nums">{limit}</span>
        <span className="ml-1">pages translated</span>
      </span>
    </span>
  )
}
