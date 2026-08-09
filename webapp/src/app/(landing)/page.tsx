import type { Metadata } from 'next';
import DemoSurface from './components/DemoSurface';
import CTAButton from './components/CTAButton';
import Logo from '@/components/Logo';
import MobileNotSupportedBanner from '@/components/MobileNotSupportedBanner';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Linea — Local-first Reading for Language Learners',
  description:
    'A local-first reading app for language learners. Your data stays on your device. Sentence-level translations and word-level alignments for Dutch, Italian, French, German, and Spanish texts, offline and private.',
  alternates: {
    canonical: 'http://localhost:3000',
  },
  robots: {
    index: true,
    follow: true,
  },
  openGraph: {
    title: 'Linea — Local-first Reading for Language Learners',
    description:
      'A local-first reading app for language learners. Your data stays on your device. Offline translations and word alignments.',
    url: 'http://localhost:3000',
    siteName: 'Linea',
    type: 'website',
    images: [{ url: '/branding/og-image.png', width: 1200, height: 630, alt: 'Linea — Local-first Reading for Language Learners' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Linea — Local-first Reading for Language Learners',
    description:
      'A local-first reading app for language learners. Your data stays on your device. Offline translations and word alignments.',
    images: ['/branding/og-image.png'],
  },
};

export default function LandingPage() {
  return (
    <>
      {/* JSON-LD Structured Data */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            '@context': 'https://schema.org',
            '@type': 'WebApplication',
            name: 'Linea',
            url: 'http://localhost:3000',
            description:
              'A local-first reading app that provides sentence-level translations and word-level alignments for language learners. Your data stays on your device. Supports Dutch, Italian, French, German, and Spanish to English.',
            applicationCategory: 'EducationalApplication',
            operatingSystem: 'Web',
            offers: {
              '@type': 'Offer',
              price: '0',
              priceCurrency: 'USD',
              description: 'Free and open — no quotas, no billing',
            },
            inLanguage: ['nl', 'it', 'fr', 'de', 'es', 'en'],
          }),
        }}
      />

      <main className="min-h-screen">
        <MobileNotSupportedBanner />
        {/* Zone 1: Title Block */}
        <section className="pt-8 md:pt-16 pb-12 text-center px-6">
          <div className="flex justify-center mb-4">
            <Logo variant="full" height={160} />
          </div>
          <div className="mb-5">
            <span className="inline-block px-2.5 py-1 rounded-full bg-primary/10 text-primary text-[10px] font-sans font-medium tracking-[0.12em] uppercase">
              Open Beta
            </span>
          </div>
          <p className="font-sans text-base text-secondary max-w-md mx-auto">
            Your data stays on your device. Start reading real books in a new language.
          </p>
        </section>

        {/* Zone 2+3: Demo Surface */}
        <section className="pb-12 px-4">
          <DemoSurface />
        </section>

        {/* How it feels */}
        <section className="pb-10 px-6">
          <div className="max-w-md mx-auto space-y-3 text-center">
            <p className="font-literata text-[15px] text-base-content/70">
              Hover a word you don&apos;t know. Its translation appears instantly.
            </p>
            <p className="font-literata text-[15px] text-base-content/70">
              Keep reading. Linea quietly learns which words you&apos;ve seen
              before — and which ones still trip you up.
            </p>
            <p className="font-literata text-[15px] text-base-content/70">
              As words become familiar, the translations step aside.
              Eventually, you&apos;re just... reading.
            </p>
          </div>
        </section>

        {/* Zone 4: CTA */}
        <section className="pb-16">
          <CTAButton />
        </section>

        {/* Zone 5: Closer */}
        <section className="border-t border-base-300 pt-12 pb-16 px-6">
          <div className="max-w-2xl mx-auto text-center">
            <p className="font-sans text-sm text-secondary mb-6">
              Translations and word alignments that adapt to what you know.
              Import any book and start reading — no flashcards, no exercises,
              just reading. Local-first: your data stays on your device.
              Built for desktop browsers; mobile is on the roadmap.
            </p>

            {/* Language pills */}
            <div className="flex justify-center gap-3 mb-8 flex-wrap">
              {[
                { flag: 'nl', name: 'Dutch' },
                { flag: 'it', name: 'Italian' },
                { flag: 'fr', name: 'French' },
                { flag: 'de', name: 'German' },
                { flag: 'es', name: 'Spanish' },
              ].map(({ flag, name }) => (
                <span
                  key={flag}
                  className="inline-flex items-center gap-1.5 font-sans text-xs text-secondary"
                >
                  <span className={`fi fi-${flag} rounded-sm`} />
                  {name}
                </span>
              ))}
            </div>

            <CTAButton />

            {/* Footer links */}
            <div className="mt-12 flex justify-center gap-4">
              <Link
                href="/privacy"
                className="font-sans text-xs text-accent hover:text-secondary transition-colors"
              >
                Privacy
              </Link>
              <Link
                href="/terms"
                className="font-sans text-xs text-accent hover:text-secondary transition-colors"
              >
                Terms
              </Link>
            </div>
          </div>
        </section>
      </main>
    </>
  );
}
