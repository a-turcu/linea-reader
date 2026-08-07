'use client'

import Link from 'next/link'
import { FiArrowLeft } from 'react-icons/fi'

export default function SettingsPage() {
  return (
    <div className="min-h-screen bg-base-100 py-12 px-4">
      <div className="max-w-lg mx-auto">
        <div className="mb-6">
          <Link href="/library" className="link link-primary text-sm inline-flex items-center gap-1">
            <FiArrowLeft className="w-3 h-3" />
            Back to Library
          </Link>
        </div>

        <h1 className="text-2xl font-bold mb-8">Account Settings</h1>

        <div className="mt-8 text-center text-sm text-base-content/50">
          <Link href="/privacy" className="link link-hover">Privacy Policy</Link>
          <span className="mx-2">&middot;</span>
          <Link href="/terms" className="link link-hover">Terms of Service</Link>
        </div>
      </div>
    </div>
  )
}