import * as Sentry from '@sentry/nextjs'

Sentry.init({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  tracesSampleRate: 0.1,
  replaysSessionSampleRate: 0,
  replaysOnErrorSampleRate: 1.0,
  integrations: [
    Sentry.replayIntegration(),
  ],
})

// Expose Sentry on window for manual testing: Sentry.captureException(new Error('test'))
if (typeof window !== 'undefined') {
  (window as unknown as Record<string, unknown>).Sentry = Sentry
}
