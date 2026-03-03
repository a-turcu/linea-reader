# Google SSO Design

## Summary

Add Google sign-in to the Interlinear Reader using Supabase's built-in OAuth support. Users can register and log in with their Google account from both the login and signup pages.

## Decisions

- **Provider**: Google only (can add others later)
- **Placement**: "Continue with Google" button on both `/login` and `/signup`
- **Account linking**: Auto-link when email matches (Supabase identity linking)
- **Approach**: Supabase native `signInWithOAuth()` — minimal code, no new server routes

## Design

### 1. Supabase Dashboard Configuration (manual)

In Supabase dashboard → Authentication → Providers → Google:
- Enable Google provider
- Add Google OAuth Client ID and Secret (from Google Cloud Console)
- Set authorized redirect URI: `https://<project>.supabase.co/auth/v1/callback`
- Enable auto-confirm for Google users

Under Authentication → General:
- Enable identity linking so email+password and Google accounts auto-merge on matching email

### 2. Frontend: Login Page (`/login`)

Add below the existing form, separated by a divider:

```
[email form]
[Sign In button]

──── or ────

[G  Continue with Google]
```

The Google button calls:
```typescript
const supabase = createClient()
await supabase.auth.signInWithOAuth({
  provider: 'google',
  options: {
    redirectTo: `${window.location.origin}/auth/callback`,
  },
})
```

Google button styling: white background, Google "G" logo (inline SVG), dark text — matching standard Google branding expectations.

### 3. Frontend: Signup Page (`/signup`)

Same pattern — "Continue with Google" button below the signup form with an "or" divider. Uses the same `signInWithOAuth` call (Google OAuth handles both registration and login in one flow).

### 4. Callback Route (`/auth/callback`)

No changes needed. The existing route already calls `exchangeCodeForSession(code)` which handles both email confirmation codes and OAuth authorization codes.

### 5. Error Handling

OAuth failures (user cancels, Google error) redirect to `/auth/callback` with an error. The existing callback route redirects to `/login?error=callback_failed`. The login page should display a user-friendly message when this query param is present.

## What's NOT Changing

- No new API routes
- No new database tables
- No server-side code changes
- No changes to session management or middleware
- No changes to the settings page or sign-out flow
