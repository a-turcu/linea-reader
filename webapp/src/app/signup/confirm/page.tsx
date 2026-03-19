'use client'

import { Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import Logo from '@/components/Logo'
import Link from 'next/link'

function ConfirmContent() {
  const searchParams = useSearchParams()
  const email = searchParams.get('email')

  return (
    <div className="min-h-screen bg-base-100 flex flex-col items-center justify-center p-4">
      <div className="flex justify-center mb-8" style={{ animation: 'fadeIn 1.5s ease-out' }}>
        <Logo variant="full" height={160} />
      </div>

      <div className="card bg-base-200 w-full max-w-sm shadow-xl" style={{ animation: 'fadeIn 0.4s ease-out' }}>
        <div className="card-body text-center">
          <h2 className="card-title text-xl justify-center mb-2">Check Your Email</h2>
          <p className="text-base-content/60">
            We sent a confirmation link to {email ? <strong>{email}</strong> : 'your email'}.
            Click the link to activate your account.
          </p>
          <Link href="/login" className="btn btn-ghost mt-4">
            Back to Login
          </Link>
        </div>
      </div>
    </div>
  )
}

export default function SignupConfirmPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen flex items-center justify-center">
        <span className="loading loading-spinner loading-lg"></span>
      </div>
    }>
      <ConfirmContent />
    </Suspense>
  )
}
