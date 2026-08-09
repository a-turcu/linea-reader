'use client'

import type { BookTranslationJob } from '../hooks/useFullBookTranslation'

interface TranslationJobsBadgeProps {
  jobs: Map<string, BookTranslationJob>
  onClick: () => void
}

export function TranslationJobsBadge({ jobs, onClick }: TranslationJobsBadgeProps) {
  const activeCount = Array.from(jobs.values()).filter(
    j => j.status === 'running' || j.status === 'retrying' || j.status === 'verifying'
  ).length

  if (jobs.size === 0) return null

  return (
    <button
      onClick={onClick}
      className="fixed bottom-6 right-6 z-50 flex items-center gap-2 rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-lg hover:opacity-90 transition-opacity"
    >
      {activeCount > 0 && (
        <span className="relative flex h-2 w-2">
          <span className="animate-ping absolute inline-flex h-2 w-2 rounded-full bg-primary-foreground opacity-75" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-primary-foreground" />
        </span>
      )}
      {activeCount > 0
        ? `Translating ${activeCount} book${activeCount > 1 ? 's' : ''}`
        : `Translation${jobs.size > 1 ? 's' : ''} done`}
    </button>
  )
}
