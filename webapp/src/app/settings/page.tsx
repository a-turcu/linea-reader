'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { FiArrowLeft, FiDownload, FiTrash2, FiUser, FiRefreshCw, FiCreditCard } from 'react-icons/fi'
import { exportUserData, deleteAccount, getUserRole, resetVocabulary } from '@/lib/db/actions'
import { createClient } from '@/lib/supabase/client'
import { db as idb } from '@/lib/db'

export default function SettingsPage() {
  const router = useRouter()
  const [exporting, setExporting] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [resettingVocab, setResettingVocab] = useState(false)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
  const [showResetVocabConfirm, setShowResetVocabConfirm] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [userEmail, setUserEmail] = useState<string | null>(null)
  const [userName, setUserName] = useState<string | null>(null)
  const [isDevUser, setIsDevUser] = useState(false)

  useEffect(() => {
    const supabase = createClient()
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (user) {
        setUserEmail(user.email ?? null)
        setUserName(user.user_metadata?.first_name ?? user.user_metadata?.full_name ?? user.user_metadata?.name ?? null)
      }
    })
    getUserRole().then(role => setIsDevUser(role === 'dev')).catch(() => {})
  }, [])

  const [quota, setQuota] = useState<{ used: number; limit: number; tier: 'free' | 'pro' | 'dev' } | null>(null)
  const [upgradeLoading, setUpgradeLoading] = useState(false)

  useEffect(() => {
    import('@/lib/db/subscription-actions').then(m => m.getWordLookupQuota()).then(setQuota).catch(() => {})
  }, [])

  const handleExport = async () => {
    setError(null)
    setExporting(true)
    try {
      const data = await exportUserData()

      // Trigger JSON file download in the browser
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `interlinear-reader-export-${new Date().toISOString().split('T')[0]}.json`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
    } catch (err) {
      console.error('Failed to export data:', err)
      setError('Failed to export data. Please try again.')
    } finally {
      setExporting(false)
    }
  }

  const handleDelete = async () => {
    setError(null)
    setDeleting(true)
    try {
      await deleteAccount()
      router.push('/login')
    } catch (err) {
      console.error('Failed to delete account:', err)
      setError('Failed to delete account. Please try again.')
      setDeleting(false)
    }
  }

  const handleResetVocabulary = async () => {
    setError(null)
    setSuccess(null)
    setResettingVocab(true)
    try {
      await resetVocabulary()
      // Clear local IndexedDB vocabulary
      await idb.wordVocab.clear()
      setSuccess('Vocabulary reset. Reload the reader to see changes.')
      setShowResetVocabConfirm(false)
    } catch (err) {
      console.error('Failed to reset vocabulary:', err)
      setError('Failed to reset vocabulary.')
    } finally {
      setResettingVocab(false)
    }
  }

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

        {error && (
          <div className="alert alert-error mb-6 text-sm">
            <span>{error}</span>
          </div>
        )}

        {success && (
          <div className="alert alert-success mb-6 text-sm">
            <span>{success}</span>
          </div>
        )}

        {/* Account Info */}
        <div className="card bg-base-200 shadow-xl mb-6">
          <div className="card-body">
            <h2 className="card-title text-lg">
              <FiUser className="w-5 h-5" />
              Account
            </h2>
            <div className="mt-2 space-y-2 text-sm">
              {userName && (
                <div className="flex items-center gap-2">
                  <span className="text-base-content/50 w-14">Name</span>
                  <span>{userName}</span>
                </div>
              )}
              <div className="flex items-center gap-2">
                <span className="text-base-content/50 w-14">Email</span>
                <span>{userEmail ?? <span className="loading loading-dots loading-xs" />}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Export Data */}
        <div className="card bg-base-200 shadow-xl mb-6">
          <div className="card-body">
            <h2 className="card-title text-lg">Export My Data</h2>
            <p className="text-base-content/60 text-sm">
              Download a JSON file containing all the data we store about you,
              including your account info, book library, and reading progress.
            </p>
            <div className="card-actions mt-4">
              <button
                className="btn btn-outline btn-sm"
                onClick={handleExport}
                disabled={exporting}
              >
                {exporting ? (
                  <span className="loading loading-spinner loading-sm" />
                ) : (
                  <FiDownload className="w-4 h-4" />
                )}
                Export Data
              </button>
            </div>
          </div>
        </div>

        {/* Billing */}
        <div className="card bg-base-200 shadow-xl mb-6">
          <div className="card-body">
            <h2 className="card-title text-lg">
              <FiCreditCard className="w-5 h-5" />
              Billing
            </h2>
            {quota ? (
              <div className="mt-2 space-y-2 text-sm">
                {quota.tier === 'free' && (
                  <>
                    <div className="flex items-center gap-2">
                      <span className="text-base-content/50 w-20">Plan</span>
                      <span>Free</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-base-content/50 w-20">Usage</span>
                      <span>{quota.used}/{quota.limit} words this month</span>
                    </div>
                    <div className="card-actions mt-4">
                      <button
                        className="btn btn-primary btn-sm"
                        onClick={async () => {
                          setUpgradeLoading(true)
                          try {
                            const { createCheckoutUrl } = await import('@/lib/db/subscription-actions')
                            const url = await createCheckoutUrl()
                            window.location.href = url
                          } catch (e) {
                            console.error('Upgrade failed:', e)
                            setUpgradeLoading(false)
                          }
                        }}
                        disabled={upgradeLoading}
                      >
                        {upgradeLoading ? (
                          <span className="loading loading-spinner loading-sm" />
                        ) : (
                          'Upgrade to Pro — €5/mo'
                        )}
                      </button>
                    </div>
                  </>
                )}
                {quota.tier === 'pro' && (
                  <>
                    <div className="flex items-center gap-2">
                      <span className="text-base-content/50 w-20">Plan</span>
                      <span className="badge badge-success badge-sm">Pro</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-base-content/50 w-20">Usage</span>
                      <span>Unlimited</span>
                    </div>
                    <p className="text-base-content/40 text-xs mt-3">
                      Billed €5/month. Manage your subscription in Lemon Squeezy.
                    </p>
                  </>
                )}
                {quota.tier === 'dev' && (
                  <>
                    <div className="flex items-center gap-2">
                      <span className="text-base-content/50 w-20">Plan</span>
                      <span className="badge badge-warning badge-sm">Dev</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-base-content/50 w-20">Usage</span>
                      <span>Unlimited</span>
                    </div>
                  </>
                )}
              </div>
            ) : (
              <div className="mt-2">
                <span className="loading loading-dots loading-xs" />
              </div>
            )}
          </div>
        </div>

        {/* Dev Tools — only visible to dev role */}
        {isDevUser && (
          <div className="card bg-base-200 shadow-xl mb-6 border border-warning/20">
            <div className="card-body">
              <h2 className="card-title text-lg text-warning">Dev Tools</h2>
              <p className="text-base-content/60 text-sm">
                Reset all vocabulary data (server + local). Useful for testing
                the knowledge layer from scratch.
              </p>
              <div className="card-actions mt-4">
                {!showResetVocabConfirm ? (
                  <button
                    className="btn btn-warning btn-outline btn-sm"
                    onClick={() => setShowResetVocabConfirm(true)}
                  >
                    <FiRefreshCw className="w-4 h-4" />
                    Reset Vocabulary
                  </button>
                ) : (
                  <div className="w-full">
                    <p className="text-sm text-warning mb-3 font-medium">
                      This will delete all word encounters from both the server and your browser.
                    </p>
                    <div className="flex gap-2">
                      <button
                        className="btn btn-warning btn-sm"
                        onClick={handleResetVocabulary}
                        disabled={resettingVocab}
                      >
                        {resettingVocab ? (
                          <span className="loading loading-spinner loading-sm" />
                        ) : (
                          'Yes, Reset Vocabulary'
                        )}
                      </button>
                      <button
                        className="btn btn-ghost btn-sm"
                        onClick={() => setShowResetVocabConfirm(false)}
                        disabled={resettingVocab}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Delete Account */}
        <div className="card bg-base-200 shadow-xl border border-error/20">
          <div className="card-body">
            <h2 className="card-title text-lg text-error">Delete My Account</h2>
            <p className="text-base-content/60 text-sm">
              Permanently delete your account and all associated data from our servers.
              Book content stored locally in your browser will not be affected.
              This action cannot be undone.
            </p>
            <div className="card-actions mt-4">
              {!showDeleteConfirm ? (
                <button
                  className="btn btn-error btn-outline btn-sm"
                  onClick={() => setShowDeleteConfirm(true)}
                >
                  <FiTrash2 className="w-4 h-4" />
                  Delete Account
                </button>
              ) : (
                <div className="w-full">
                  <p className="text-sm text-error mb-3 font-medium">
                    Are you sure? This will permanently delete your account.
                  </p>
                  <div className="flex gap-2">
                    <button
                      className="btn btn-error btn-sm"
                      onClick={handleDelete}
                      disabled={deleting}
                    >
                      {deleting ? (
                        <span className="loading loading-spinner loading-sm" />
                      ) : (
                        'Yes, Delete My Account'
                      )}
                    </button>
                    <button
                      className="btn btn-ghost btn-sm"
                      onClick={() => setShowDeleteConfirm(false)}
                      disabled={deleting}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer links */}
        <div className="mt-8 text-center text-sm text-base-content/50">
          <Link href="/privacy" className="link link-hover">Privacy Policy</Link>
          <span className="mx-2">&middot;</span>
          <Link href="/terms" className="link link-hover">Terms of Service</Link>
        </div>
      </div>
    </div>
  )
}
