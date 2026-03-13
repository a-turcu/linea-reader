'use client'

import { useState, useCallback, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { signupWithInviteCode } from '@/app/signup/actions'
import { Eye, EyeOff } from 'lucide-react'
import Logo from '@/components/Logo'
import Link from 'next/link'

type Mode = 'login' | 'signup' | 'forgot'

function AuthContent({ initialMode }: { initialMode: Mode }) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [callbackError] = useState(() => searchParams.get('error'))

  const [mode, setMode] = useState<Mode>(initialMode)
  const [transitioning, setTransitioning] = useState(false)

  // Login state
  const [loginEmail, setLoginEmail] = useState('')
  const [loginPassword, setLoginPassword] = useState('')

  // Signup state
  const [firstName, setFirstName] = useState('')
  const [signupEmail, setSignupEmail] = useState('')
  const [signupPassword, setSignupPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [inviteCode, setInviteCode] = useState('')
  const [signupSuccess, setSignupSuccess] = useState(false)

  // Forgot password state
  const [forgotEmail, setForgotEmail] = useState('')
  const [resetSent, setResetSent] = useState(false)

  // Password visibility
  const [showLoginPassword, setShowLoginPassword] = useState(false)
  const [showSignupPassword, setShowSignupPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)

  // Shared
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const switchMode = useCallback((newMode: Mode) => {
    if (newMode === mode) return
    setTransitioning(true)
    setError(null)
    setResetSent(false)

    // Wait for fade out, then switch and fade in
    setTimeout(() => {
      setMode(newMode)
      // Update URL without full navigation
      const urlMap: Record<Mode, string> = { login: '/login', signup: '/signup', forgot: '/login' }
      window.history.replaceState(null, '', urlMap[newMode])
      setTransitioning(false)
    }, 200)
  }, [mode])

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setLoading(true)

    const supabase = createClient()
    const { error } = await supabase.auth.signInWithPassword({
      email: loginEmail,
      password: loginPassword,
    })

    if (error) {
      setError(error.message)
      setLoading(false)
      return
    }

    router.refresh()
    router.push('/library?fresh=1')
  }

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    if (signupPassword !== confirmPassword) {
      setError('Passwords do not match.')
      return
    }

    setLoading(true)

    const result = await signupWithInviteCode(signupEmail, signupPassword, inviteCode, firstName.trim())

    if (result.error) {
      setError(result.error)
      setLoading(false)
      return
    }

    setSignupSuccess(true)
    setLoading(false)
  }

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setLoading(true)

    const supabase = createClient()
    const { error } = await supabase.auth.resetPasswordForEmail(forgotEmail, {
      redirectTo: `${window.location.origin}/auth/callback?type=recovery`,
    })

    if (error) {
      setError(error.message)
      setLoading(false)
      return
    }

    setResetSent(true)
    setLoading(false)
  }

  if (signupSuccess) {
    return (
      <div className="min-h-screen bg-base-100 flex items-center justify-center p-4">
        <div className="card bg-base-200 w-full max-w-sm shadow-xl" style={{ animation: 'fadeIn 0.4s ease-out' }}>
          <div className="card-body text-center">
            <div className="flex justify-center mb-2">
              <Logo variant="full" height={48} />
            </div>
            <h2 className="card-title text-xl justify-center mb-2">Check Your Email</h2>
            <p className="text-base-content/60">
              We sent a confirmation link to <strong>{signupEmail}</strong>.
              Click the link to activate your account.
            </p>
            <button onClick={() => { setSignupSuccess(false); switchMode('login') }} className="btn btn-ghost mt-4">
              Back to Login
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-base-100 flex flex-col items-center justify-center p-4">
      {/* Logo stays in place — never re-mounts */}
      <div className="flex justify-center mb-8" style={{ animation: 'fadeIn 1.5s ease-out' }}>
        <Logo variant="full" height={160} />
      </div>

      {/* Card container stays in place, content crossfades */}
      <div className="card bg-base-200 w-full max-w-sm shadow-xl">
        <div
          className="card-body transition-opacity duration-200 ease-in-out"
          style={{ opacity: transitioning ? 0 : 1 }}
        >
          {mode === 'login' ? (
            <>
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
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    required
                    autoFocus
                    autoComplete="email"
                  />
                </div>

                <div className="form-control">
                  <label className="label">
                    <span className="label-text">Password</span>
                  </label>
                  <div className="relative">
                    <input
                      type={showLoginPassword ? 'text' : 'password'}
                      className="input input-bordered w-full pr-10"
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      required
                      autoComplete="current-password"
                    />
                    <button
                      type="button"
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-base-content/40 hover:text-base-content/70 transition-colors"
                      onClick={() => setShowLoginPassword(!showLoginPassword)}
                      tabIndex={-1}
                    >
                      {showLoginPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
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

              <p className="text-center text-sm mt-4">
                Don&apos;t have an account?{' '}
                <button onClick={() => switchMode('signup')} className="link link-primary">
                  Sign up
                </button>
              </p>
              <p className="text-center text-sm mt-1">
                <button onClick={() => switchMode('forgot')} className="link link-primary text-base-content/50 hover:text-primary">
                  Forgot password?
                </button>
              </p>
            </>
          ) : mode === 'forgot' ? (
            <>
              <p className="text-center text-base-content/60 text-sm mb-4">
                {resetSent ? 'Check your email' : 'Reset your password'}
              </p>

              {resetSent ? (
                <div className="text-center">
                  <p className="text-base-content/60 text-sm mb-4">
                    We sent a reset link to <strong>{forgotEmail}</strong>.
                    Click the link to set a new password.
                  </p>
                  <button onClick={() => switchMode('login')} className="btn btn-ghost">
                    Back to Sign In
                  </button>
                </div>
              ) : (
                <>
                  <form onSubmit={handleForgotPassword} className="space-y-4">
                    <div className="form-control">
                      <label className="label">
                        <span className="label-text">Email</span>
                      </label>
                      <input
                        type="email"
                        className="input input-bordered w-full"
                        value={forgotEmail}
                        onChange={(e) => setForgotEmail(e.target.value)}
                        required
                        autoFocus
                        autoComplete="email"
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
                      {loading ? <span className="loading loading-spinner loading-sm" /> : 'Send Reset Link'}
                    </button>
                  </form>

                  <p className="text-center text-sm mt-4">
                    <button onClick={() => switchMode('login')} className="link link-primary">
                      Back to Sign In
                    </button>
                  </p>
                </>
              )}
            </>
          ) : (
            <>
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
                    autoComplete="off"
                  />
                </div>

                <div className="form-control">
                  <label className="label">
                    <span className="label-text">What should we call you?</span>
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
                    value={signupEmail}
                    onChange={(e) => setSignupEmail(e.target.value)}
                    required
                    autoComplete="email"
                  />
                </div>

                <div className="form-control">
                  <label className="label">
                    <span className="label-text">Password</span>
                  </label>
                  <div className="relative">
                    <input
                      type={showSignupPassword ? 'text' : 'password'}
                      className="input input-bordered w-full pr-10"
                      value={signupPassword}
                      onChange={(e) => setSignupPassword(e.target.value)}
                      required
                      minLength={6}
                      autoComplete="new-password"
                    />
                    <button
                      type="button"
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-base-content/40 hover:text-base-content/70 transition-colors"
                      onClick={() => setShowSignupPassword(!showSignupPassword)}
                      tabIndex={-1}
                    >
                      {showSignupPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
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
                  <div className="relative">
                    <input
                      type={showConfirmPassword ? 'text' : 'password'}
                      className="input input-bordered w-full pr-10"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      required
                      minLength={6}
                      autoComplete="new-password"
                    />
                    <button
                      type="button"
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-base-content/40 hover:text-base-content/70 transition-colors"
                      onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                      tabIndex={-1}
                    >
                      {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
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

              <p className="text-center text-sm mt-4">
                Already have an account?{' '}
                <button onClick={() => switchMode('login')} className="link link-primary">
                  Sign in
                </button>
              </p>
            </>
          )}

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

export default function AuthPage({ initialMode }: { initialMode: Mode }) {
  return (
    <Suspense fallback={
      <div className="min-h-screen flex items-center justify-center">
        <span className="loading loading-spinner loading-lg"></span>
      </div>
    }>
      <AuthContent initialMode={initialMode} />
    </Suspense>
  )
}
