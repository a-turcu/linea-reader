'use client'

import { useState, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import Logo from '@/components/Logo'

function LoginContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [callbackError] = useState(() => searchParams.get('error'))
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setLoading(true)

    const supabase = createClient()
    const { error } = await supabase.auth.signInWithPassword({ email, password })

    if (error) {
      setError(error.message)
      setLoading(false)
      return
    }

    router.refresh()
    router.push('/library?fresh=1')
  }

  return (
    <div className="min-h-screen bg-base-100 flex flex-col items-center justify-center p-4">
      <div className="flex justify-center mb-8" style={{ animation: 'fadeIn 1.5s ease-out' }}>
        <Logo variant="full" height={160} />
      </div>
      <div className="card bg-base-200 w-full max-w-sm shadow-xl">
        <div className="card-body">
          <p className="text-center text-base-content/60 text-sm mb-4">
            Sign in to your account
          </p>

          <form onSubmit={handleLogin} className="space-y-4">
            <div className="form-control">
              <label className="label">
                <span className="label-text">Email</span>
              </label>
              <input
                type="email"
                className="input input-bordered w-full"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoFocus
              />
            </div>

            <div className="form-control">
              <label className="label">
                <span className="label-text">Password</span>
              </label>
              <input
                type="password"
                className="input input-bordered w-full"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>

            {(error || callbackError) && (
              <div className="alert alert-error text-sm">
                <span>{error || 'Sign in failed. Please try again.'}</span>
              </div>
            )}

            <button
              type="submit"
              className="btn btn-primary w-full"
              disabled={loading}
            >
              {loading ? <span className="loading loading-spinner loading-sm" /> : 'Sign In'}
            </button>
          </form>

          {/* Google OAuth hidden during private beta */}

          <p className="text-center text-sm mt-4">
            Don&apos;t have an account?{' '}
            <Link href="/signup" className="link link-primary">
              Sign up
            </Link>
          </p>

          <div className="text-center text-xs mt-4 text-base-content/40">
            <Link href="/privacy" className="link link-hover">Privacy Policy</Link>
            <span className="mx-2">&middot;</span>
            <Link href="/terms" className="link link-hover">Terms of Service</Link>
          </div>
        </div>
      </div>
    </div>
  )
}

export default function LoginPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen flex items-center justify-center">
        <span className="loading loading-spinner loading-lg"></span>
      </div>
    }>
      <LoginContent />
    </Suspense>
  )
}
