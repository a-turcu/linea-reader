'use client'

import { FiMessageSquare } from 'react-icons/fi'
import { trackEvent } from '@/lib/analytics'

export default function FeedbackButton() {
  const url = process.env.NEXT_PUBLIC_FEEDBACK_URL
  if (!url) return null

  return (
    <button
      className="btn btn-ghost btn-sm hover:bg-base-content/15"
      onClick={() => {
        trackEvent('feedback_clicked')
        window.open(url, '_blank', 'noopener,noreferrer')
      }}
      title="Send feedback"
    >
      <FiMessageSquare className="w-4 h-4" />
    </button>
  )
}
