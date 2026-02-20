import Link from 'next/link'

export default function PrivacyPolicyPage() {
  return (
    <div className="min-h-screen bg-base-100 py-12 px-4">
      <div className="max-w-2xl mx-auto">
        <div className="mb-6">
          <Link href="/library" className="link link-primary text-sm">
            &larr; Back to Library
          </Link>
        </div>

        <article className="prose prose-invert max-w-none">
          <h1>Privacy Policy</h1>
          <p className="text-base-content/60">Last updated: February 20, 2026</p>

          <h2>What Data We Collect</h2>
          <p>When you use Interlinear Reader, we collect the following information:</p>
          <ul>
            <li><strong>Account information</strong> &mdash; your email address and password (hashed)</li>
            <li><strong>Reading progress</strong> &mdash; which page you are on in each book</li>
            <li><strong>Book metadata</strong> &mdash; title, author, language, and format of books you import</li>
            <li><strong>Book covers</strong> &mdash; cover images extracted from EPUB files you import</li>
          </ul>

          <h2>How We Use Your Data</h2>
          <p>Your data is used solely to provide and improve the reading service:</p>
          <ul>
            <li>Authenticate your account and maintain your session</li>
            <li>Sync your reading progress and book library across devices</li>
            <li>Display your book covers in the library view</li>
          </ul>
          <p>We do not sell your data or use it for advertising.</p>

          <h2>Third-Party Services</h2>
          <p>Interlinear Reader relies on the following third-party services:</p>
          <ul>
            <li><strong>Supabase</strong> &mdash; authentication, database, and file storage</li>
            <li><strong>PostHog</strong> &mdash; privacy-friendly product analytics</li>
            <li><strong>Sentry</strong> &mdash; error monitoring and crash reporting</li>
          </ul>
          <p>
            Each of these services has their own privacy policies.
            We only share the minimum data necessary for each service to function.
          </p>

          <h2>Data Storage and Retention</h2>
          <p>
            Your data is stored securely in our Supabase-hosted database. Book content
            (the actual text of books you import) is stored locally in your browser
            using IndexedDB and is never uploaded to our servers.
          </p>
          <p>
            We retain your data for as long as your account exists. When you delete
            your account, all associated data is permanently removed from our servers.
          </p>

          <h2>Your Rights</h2>
          <p>You have the right to:</p>
          <ul>
            <li>
              <strong>Export your data</strong> &mdash; download all data we store about you
              from <Link href="/settings" className="link link-primary">Account Settings</Link>
            </li>
            <li>
              <strong>Delete your account</strong> &mdash; permanently remove your account and
              all associated data from <Link href="/settings" className="link link-primary">Account Settings</Link>
            </li>
          </ul>

          <h2>Cookies</h2>
          <p>
            We use essential cookies for authentication and session management.
            We do not use third-party tracking cookies.
          </p>

          <h2>Contact</h2>
          <p>
            If you have questions about this privacy policy, please contact us
            at <a href="mailto:privacy@interlinearreader.com" className="link link-primary">privacy@interlinearreader.com</a>.
          </p>
        </article>
      </div>
    </div>
  )
}
