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
          <p className="text-base-content/60">Last updated: April 7, 2026</p>

          <p>
            Linea (&ldquo;we&rdquo;, &ldquo;us&rdquo;) operates readlinea.com, a reading app
            that helps language learners read real books with sentence-level translations and
            word-level alignments. This policy explains what data we process, why we process
            it, and what rights you have over it.
          </p>

          <h2>Who is the data controller?</h2>
          <p>
            Linea is the data controller for personal data processed through readlinea.com.
            You can contact us at{' '}
            <a href="mailto:privacy@readlinea.com" className="link link-primary">
              privacy@readlinea.com
            </a>
            .
          </p>

          <h2>What data we collect</h2>
          <ul>
            <li>
              <strong>Library and reading state</strong> &mdash; metadata about books you import
              (title, author, language, cover image, file hash), your reading progress, and your
              view preferences. Book files you import are processed by your browser and stored
              locally.
            </li>
            <li>
              <strong>Book text you choose to translate</strong> &mdash; when you translate a
              page, the source text is sent to our translation and alignment providers so we can
              return translated and aligned sentences.
            </li>
            <li>
              <strong>Vocabulary and knowledge data</strong> &mdash; words you encounter, look up,
              or hover over, and the familiarity scores Linea computes from those signals. This
              powers the adaptive translation fading.
            </li>
            <li>
              <strong>Payment information</strong> &mdash; if you subscribe to a paid plan,
              Lemon Squeezy processes your payment. We receive your subscription status but
              never see your card details.
            </li>
          </ul>

          <h2>Legal basis for processing (GDPR)</h2>
          <p>If you are in the European Economic Area or the UK, we process your data on the following legal bases:</p>
          <ul>
            <li>
              <strong>Performance of a contract</strong> &mdash; to provide the reading service
              (storing your library, translating pages, tracking quota).
            </li>
            <li>
              <strong>Legal obligation</strong> &mdash; when we need to comply with applicable
              law (e.g. tax records for subscription payments).
            </li>
          </ul>

          <h2>How we use your data</h2>
          <ul>
            <li>Store your library, reading progress, and vocabulary across devices</li>
            <li>Generate sentence translations, word alignments, and definitions via our AI providers</li>
            <li>Fade translations for words you already know (the knowledge layer)</li>
            <li>Process subscription payments and enforce quota limits</li>
          </ul>
          <p>We do not sell your data or use it for advertising.</p>

          <h2>Subprocessors and third-party services</h2>
          <p>We share the minimum data necessary with the following service providers:</p>
          <ul>
            <li><strong>Vercel</strong> (United States) &mdash; web hosting and serverless functions</li>
            <li><strong>Groq</strong> (United States) &mdash; LLM provider for translation, word alignment, idiom detection, and word definitions. Source text you translate is sent to Groq&rsquo;s API. Groq does not train on API data.</li>
            <li><strong>Lemon Squeezy</strong> (United States) &mdash; payment processing for paid plans</li>
          </ul>

          <h2>International data transfers</h2>
          <p>
            The subprocessors listed above are based in or process data in the United States.
            If you are in the European Economic Area, the UK, or Switzerland, your personal
            data is transferred to the US. These transfers are protected by Standard
            Contractual Clauses and/or the EU-US Data Privacy Framework where applicable. You
            can request copies of the relevant safeguards by contacting us.
          </p>

          <h2>Data retention</h2>
          <ul>
            <li>
              Your library, reading state, and vocabulary data are kept for as long as you use
              the service. When you delete your account, your account record, library, reading
              state, and vocabulary data are permanently removed.
            </li>
            <li>
              Cached translations are retained and shared across users reading the same book,
              because they are not tied to your identity once cached.
            </li>
            <li>
              <strong>Payment records</strong> are retained for as long as required by tax law.
            </li>
          </ul>

          <h2>Your rights</h2>
          <p>
            Under GDPR and similar laws, you have the right to access, correct, delete, export,
            and restrict processing of your personal data, and to object to processing. You also
            have the right to lodge a complaint with your local data protection authority.
          </p>
          <ul>
            <li>
              <strong>Access / export your data</strong> &mdash; download everything we store
              about you from{' '}
              <Link href="/settings" className="link link-primary">
                Account Settings
              </Link>
              .
            </li>
            <li>
              <strong>Delete your account</strong> &mdash; permanently remove your account and
              all associated data from{' '}
              <Link href="/settings" className="link link-primary">
                Account Settings
              </Link>
              .
            </li>
            <li>
              <strong>Other requests</strong> &mdash; email{' '}
              <a href="mailto:privacy@readlinea.com" className="link link-primary">
                privacy@readlinea.com
              </a>{' '}
              and we will respond within 30 days.
            </li>
          </ul>

          <h2>Children</h2>
          <p>
            Linea is not directed at children under 16. We do not knowingly collect personal
            data from children under 16. If you believe a child has provided us with personal
            data, please contact us and we will delete it.
          </p>

          <h2>Changes to this policy</h2>
          <p>
            We may update this policy from time to time. When we make material changes, we will
            update the &ldquo;Last updated&rdquo; date and, for significant changes, notify you
            by email or an in-app notice.
          </p>

          <h2>Contact</h2>
          <p>
            If you have questions about this privacy policy or want to exercise your rights,
            email us at{' '}
            <a href="mailto:privacy@readlinea.com" className="link link-primary">
              privacy@readlinea.com
            </a>
            .
          </p>
        </article>
      </div>
    </div>
  )
}