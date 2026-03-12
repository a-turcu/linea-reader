'use client'

import { useState } from 'react'
import Link from 'next/link'
import { signupWithInviteCode } from './actions'
import Logo from '@/components/Logo'

export default function SignupPage() {
  const [firstName, setFirstName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [inviteCode, setInviteCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [success, setSuccess] = useState(false)

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    if (password !== confirmPassword) {
      setError('Passwords do not match.')
      return
    }

    setLoading(true)

    const result = await signupWithInviteCode(email, password, inviteCode, firstName.trim())

    if (result.error) {
      setError(result.error)
      setLoading(false)
      return
    }

    setSuccess(true)
    setLoading(false)
  }

  if (success) {
    return (
      <div className="min-h-screen bg-base-100 flex items-center justify-center p-4">
        <div className="card bg-base-200 w-full max-w-sm shadow-xl">
          <div className="card-body text-center">
            <div className="flex justify-center mb-2">
              <Logo variant="full" height={48} />
            </div>
            <h2 className="card-title text-xl justify-center mb-2">Check Your Email</h2>
            <p className="text-base-content/60">
              We sent a confirmation link to <strong>{email}</strong>.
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

  return (
    <div className="min-h-screen bg-base-100 flex items-center justify-center p-4">
      <div className="card bg-base-200 w-full max-w-sm shadow-xl">
        <div className="card-body">
          <div className="flex justify-center mb-2">
            <Logo variant="full" height={48} />
          </div>
          <div className="badge badge-primary badge-outline mx-auto">Private Beta</div>
          <p className="text-center text-base-content/60 text-sm mb-4 mt-2">
            Create a new account
          </p>

          <form onSubmit={handleSignup} className="space-y-4">
            <div className="form-control">
              <label className="label">
                <span className="label-text">Invite Code</span>
              </label>
              <input
                type="text"
                className="input input-bordered w-full"
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value)}
                placeholder="Enter your invite code"
                required
                autoFocus
              />
            </div>

            <div className="form-control">
              <label className="label">
                <span className="label-text">First Name</span>
              </label>
              <input
                type="text"
                className="input input-bordered w-full"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                required
                autoComplete="given-name"
              />
            </div>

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
                autoComplete="email"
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
                minLength={6}
                autoComplete="new-password"
              />
              <label className="label">
                <span className="label-text-alt text-base-content/50">
                  Minimum 6 characters
                </span>
              </label>
            </div>

            <div className="form-control">
              <label className="label">
                <span className="label-text">Confirm Password</span>
              </label>
              <input
                type="password"
                className="input input-bordered w-full"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
                minLength={6}
                autoComplete="new-password"
              />
            </div>

            {error && (
              <div className="alert alert-error text-sm">
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              className="btn btn-primary w-full"
              disabled={loading}
            >
              {loading ? <span className="loading loading-spinner loading-sm" /> : 'Sign Up'}
            </button>
          </form>

          {/* Google OAuth hidden during private beta */}

          <p className="text-center text-sm mt-4">
            Already have an account?{' '}
            <Link href="/login" className="link link-primary">
              Sign in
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
