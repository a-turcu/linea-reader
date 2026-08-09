import Link from 'next/link'

export default function PrivacyPolicyPage() {
  return (
    <div className="min-h-screen bg-base-100 py-12 px-4">
      <div className="max-w-2xl mx-auto">
        <div className="mb-6">
          <Link href="/" className="link link-primary text-sm">
            &larr; Back to Linea
          </Link>
        </div>

        <article className="prose prose-invert max-w-none">
          <h1>Privacy Policy</h1>
          <p className="text-base-content/60">Last updated: August 7, 2026</p>

          <p>
            Linea (&ldquo;we&rdquo;, &ldquo;us&rdquo;) is a local-first reading app for
            language learners. This privacy policy explains how Linea handles your data.
          </p>

          <h2>Data stays on your device</h2>
          <p>
            Linea is designed to be local-first. Your library, reading progress, vocabulary
            data, and the books you import all stay on your device. We do not collect, store,
            or transmit your personal data to our servers.
          </p>

          <h2>What data Linea uses</h2>
          <ul>
            <li>
              <strong>Library and reading state</strong> &mdash; stored locally on your device.
              Includes metadata about books you import (title, author, language, cover image),
              your reading progress, and your view preferences.
            </li>
            <li>
              <strong>Book text you choose to translate</strong> &mdash; when you translate a
              page, the source text is sent to translation and alignment providers so we can
              return translated and aligned sentences. This data is not stored by us beyond
              the immediate request.
            </li>
            <li>
              <strong>Vocabulary and knowledge data</strong> &mdash; words you encounter, look
              up, or hover over, and the familiarity scores Linea computes from those signals.
              This data stays on your device and powers the adaptive translation fading.
            </li>
          </ul>

          <h2>Third-party services</h2>
          <p>
            Linea does not use analytics, telemetry, or third-party tracking. The only
            external services involved are the translation and alignment providers you use
            when translating pages. These providers receive only the text you choose to
            translate.
          </p>

          <h2>Changes to this policy</h2>
          <p>
            We may update this policy from time to time. When we make material changes, we
            will update the &ldquo;Last updated&rdquo; date and notify you in-app.
          </p>

          <h2>Contact</h2>
          <p>
            If you have questions about this privacy policy, email us at{' '}
            <a href="mailto:support@example.com" className="link link-primary">
              support@example.com
            </a>
            .
          </p>
        </article>
      </div>
    </div>
  )
}
