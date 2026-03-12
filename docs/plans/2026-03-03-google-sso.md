# Google SSO Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Add "Continue with Google" sign-in to both login and signup pages using Supabase's built-in OAuth.

**Architecture:** Supabase handles the entire OAuth flow — we just call `signInWithOAuth({ provider: 'google' })` from the frontend. The existing `/auth/callback` route already exchanges codes for sessions. No new API routes or server-side changes.

**Tech Stack:** Supabase Auth (OAuth), Next.js client components, DaisyUI

**Design doc:** `docs/plans/2026-03-03-google-sso-design.md`

---

### Task 1: Extract GoogleSignInButton component

**Files:**
- Create: `webapp/src/app/components/GoogleSignInButton.tsx`

**Step 1: Create the shared button component**

This is a client component used on both login and signup pages. It handles the OAuth call and displays a loading state.

```tsx
'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'

export function GoogleSignInButton() {
  const [loading, setLoading] = useState(false)

  const handleGoogleSignIn = async () => {
    setLoading(true)
    const supabase = createClient()
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
      },
    })
    if (error) {
      // OAuth redirect failed — unlikely but reset loading
      setLoading(false)
    }
  }

  return (
    <button
      type="button"
      onClick={handleGoogleSignIn}
      disabled={loading}
      className="btn btn-outline w-full bg-white hover:bg-gray-50 text-gray-700 border-gray-300 hover:border-gray-400"
    >
      {loading ? (
        <span className="loading loading-spinner loading-sm" />
      ) : (
        <>
          <svg className="w-5 h-5" viewBox="0 0 24 24">
            <path
              d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"
              fill="#4285F4"
            />
            <path
              d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              fill="#34A853"
            />
            <path
              d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
              fill="#FBBC05"
            />
            <path
              d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
              fill="#EA4335"
            />
          </svg>
          Continue with Google
        </>
      )}
    </button>
  )
}
```

**Step 2: Verify it builds**

Run: `cd webapp && npx next build --no-lint 2>&1 | tail -5` (or just `npm run dev` and check no errors)

**Step 3: Commit**

```bash
git add webapp/src/app/components/GoogleSignInButton.tsx
git commit -m "feat: add GoogleSignInButton component"
```

---

### Task 2: Add Google sign-in to login page

**Files:**
- Modify: `webapp/src/app/login/page.tsx`

**Step 1: Add the Google button and divider below the form**

Import `GoogleSignInButton` and add it after the closing `</form>` tag and before the "Don't have an account?" paragraph. Also read `searchParams` to handle the `?error=callback_failed` case (shown when OAuth callback fails).

After the `</form>` closing tag (line 83), add:

```tsx
          <div className="divider text-xs text-base-content/40">or</div>
          <GoogleSignInButton />
```

Also add `useSearchParams` to show an error when redirected from a failed OAuth callback. At the top of the component, add:

```tsx
import { useSearchParams } from 'next/navigation'
```

Inside the component, add:

```tsx
const searchParams = useSearchParams()
const callbackError = searchParams.get('error')
```

And in the error display area (alongside the existing `{error && ...}` block), add handling for `callbackError`:

```tsx
{(error || callbackError) && (
  <div className="alert alert-error text-sm">
    <span>{error || 'Sign in failed. Please try again.'}</span>
  </div>
)}
```

**Step 2: Verify visually**

Run: `npm run dev` — navigate to `/login`, confirm the divider and Google button appear below the form.

**Step 3: Commit**

```bash
git add webapp/src/app/login/page.tsx
git commit -m "feat: add Google sign-in to login page"
```

---

### Task 3: Add Google sign-in to signup page

**Files:**
- Modify: `webapp/src/app/signup/page.tsx`

**Step 1: Add the same Google button and divider**

Import `GoogleSignInButton` and add it after the `</form>` tag (line 113), before the "Already have an account?" paragraph:

```tsx
          <div className="divider text-xs text-base-content/40">or</div>
          <GoogleSignInButton />
```

**Step 2: Verify visually**

Run: `npm run dev` — navigate to `/signup`, confirm the divider and Google button appear below the form.

**Step 3: Commit**

```bash
git add webapp/src/app/signup/page.tsx
git commit -m "feat: add Google sign-in to signup page"
```

---

### Task 4: Supabase dashboard configuration (manual)

This task is done manually in the Supabase dashboard and Google Cloud Console — not in code.

**Step 1: Create Google OAuth credentials**

1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Create or select a project
3. Navigate to APIs & Services → Credentials
4. Create OAuth 2.0 Client ID (Web application)
5. Add authorized redirect URI: `https://pbpevnboaxpoaouurrrw.supabase.co/auth/v1/callback`
6. Copy the Client ID and Client Secret

**Step 2: Configure Supabase**

1. Go to Supabase Dashboard → Authentication → Providers → Google
2. Enable the Google provider
3. Paste Client ID and Client Secret
4. Save

**Step 3: Enable identity linking**

1. Go to Authentication → General settings
2. Ensure "Allow identity linking" is enabled (auto-link accounts with matching email)

**Step 4: Test end-to-end**

1. Navigate to `/login` → click "Continue with Google"
2. Complete Google consent screen
3. Verify redirect to `/library` with active session
4. Sign out → navigate to `/signup` → click "Continue with Google"
5. Verify same behavior
