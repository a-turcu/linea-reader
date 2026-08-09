'use client'

import { formatCostUsd } from '@/lib/pricing'
import type { Book } from '@/types/book'
import type { BookTranslationJob } from '../hooks/useFullBookTranslation'

interface TranslationJobsModalProps {
  jobs: Map<string, BookTranslationJob>
  books: Book[]
  onStop: (bookId: string) => void
  onRetry: (book: Book) => void
  onDismiss: (bookId: string) => void
  onClose: () => void
}

function StatusLabel({ status }: { status: BookTranslationJob['status'] }) {
  const labels: Record<BookTranslationJob['status'], { text: string; className: string }> = {
    running: { text: 'Translating', className: 'text-blue-600 dark:text-blue-400' },
    paused: { text: 'Stopped', className: 'text-yellow-600 dark:text-yellow-400' },
    completed: { text: 'Complete', className: 'text-green-600 dark:text-green-400' },
    error: { text: 'Error', className: 'text-red-600 dark:text-red-400' },
    verifying: { text: 'Verifying', className: 'text-blue-600 dark:text-blue-400' },
    retrying: { text: 'Retrying', className: 'text-blue-600 dark:text-blue-400' },
  }
  const { text, className } = labels[status]
  return <span className={`text-xs font-medium ${className}`}>{text}</span>
}

function JobRow({
  job, book, onStop, onRetry, onDismiss,
}: {
  job: BookTranslationJob
  book?: Book
  onStop: (bookId: string) => void
  onRetry: (book: Book) => void
  onDismiss: (bookId: string) => void
}) {
  const progress = job.totalPages > 0 ? (job.completedPages / job.totalPages) * 100 : 0
  const isActive = job.status === 'running' || job.status === 'retrying' || job.status === 'verifying'
  const hasGaps = job.failedTranslations.length > 0 || job.failedAlignments.length > 0

  return (
    <div className="border-b border-border last:border-0 py-3 px-4">
      <div className="flex items-center justify-between mb-1">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-medium text-sm truncate">{job.title}</span>
          <StatusLabel status={job.status} />
        </div>
        <span className="text-xs text-muted-foreground ml-2 shrink-0">
          {formatCostUsd(job.costUsd)}
        </span>
      </div>

      {/* Progress bar */}
      <div className="w-full h-1.5 bg-muted rounded-full mb-1.5">
        <div
          className="h-full bg-primary rounded-full transition-all duration-300"
          style={{ width: `${progress}%` }}
        />
      </div>

      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>
          {job.completedPages} / {job.totalPages} pages
          {hasGaps && job.status === 'completed' && (
            <span className="text-yellow-600 dark:text-yellow-400 ml-1">
              ({job.failedTranslations.length} untranslated, {job.failedAlignments.length} unaligned)
            </span>
          )}
        </span>

        <div className="flex items-center gap-1">
          {isActive && (
            <button
              onClick={() => onStop(job.bookId)}
              className="text-xs px-2 py-0.5 rounded hover:bg-muted transition-colors"
            >
              Stop
            </button>
          )}
          {!isActive && hasGaps && book && (
            <button
              onClick={() => onRetry(book)}
              className="text-xs px-2 py-0.5 rounded hover:bg-muted transition-colors text-blue-600 dark:text-blue-400"
            >
              Retry failed
            </button>
          )}
          {!isActive && (
            <button
              onClick={() => onDismiss(job.bookId)}
              className="text-xs px-2 py-0.5 rounded hover:bg-muted transition-colors"
            >
              Dismiss
            </button>
          )}
        </div>
      </div>

      {job.error && (
        <p className="text-xs text-red-600 dark:text-red-400 mt-1">{job.error}</p>
      )}
    </div>
  )
}

export function TranslationJobsModal({
  jobs, books, onStop, onRetry, onDismiss, onClose,
}: TranslationJobsModalProps) {
  const jobList = Array.from(jobs.values())
  if (jobList.length === 0) return null

  const totalCost = jobList.reduce((sum, j) => sum + j.costUsd, 0)

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />

      {/* Modal */}
      <div className="relative bg-background rounded-lg shadow-xl w-full max-w-md max-h-[80vh] flex flex-col">
        <div className="flex items-center justify-between px-4 py-3 border-b border-border">
          <h2 className="text-sm font-semibold">Book Translations</h2>
          <div className="flex items-center gap-3">
            <span className="text-xs text-muted-foreground">Total: {formatCostUsd(totalCost)}</span>
            <button
              onClick={onClose}
              className="text-muted-foreground hover:text-foreground transition-colors"
            >
              ✕
            </button>
          </div>
        </div>

        <div className="overflow-y-auto flex-1">
          {jobList.map(job => (
            <JobRow
              key={job.bookId}
              job={job}
              book={books.find(b => b.id === job.bookId)}
              onStop={onStop}
              onRetry={onRetry}
              onDismiss={onDismiss}
            />
          ))}
        </div>
      </div>
    </div>
  )
}
