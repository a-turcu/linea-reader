import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import DemoSurface from './components/DemoSurface';
import CTAButton from './components/CTAButton';
import Logo from '@/components/Logo';
import MobileNotSupportedBanner from '@/components/MobileNotSupportedBanner';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Linea — Subtitles for Reading',
  description:
    'Start reading real books in a new language. Linea provides sentence-level translations and word-level alignments for Dutch, Italian, French, German, and Spanish texts, adapting to what you know.',
  alternates: {
    canonical: 'https://www.readlinea.com',
  },
  robots: {
    index: true,
    follow: true,
  },
  openGraph: {
    title: 'Linea — Subtitles for Reading',
    description:
      'Start reading real books in a new language. Translations and word alignments that adapt to what you know.',
    url: 'https://www.readlinea.com',
    siteName: 'Linea',
    type: 'website',
    images: [{ url: '/branding/og-image.png', width: 1200, height: 630, alt: 'Linea — Subtitles for Reading' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Linea — Subtitles for Reading',
    description:
      'Start reading real books in a new language. Translations and word alignments that adapt to what you know.',
    images: ['/branding/og-image.png'],
  },
};

export default async function LandingPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (user) redirect('/library');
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
            url: 'https://www.readlinea.com',
            description:
              'A reading app that provides sentence-level translations and word-level alignments for language learners. Supports Dutch, Italian, French, German, and Spanish to English.',
            applicationCategory: 'EducationalApplication',
            operatingSystem: 'Web',
            offers: {
              '@type': 'Offer',
              price: '0',
              priceCurrency: 'USD',
              description: 'Free tier: 50 translated pages per month',
            },
            inLanguage: ['nl', 'it', 'fr', 'de', 'es', 'en'],
          }),
        }}
      />

      <main className="min-h-screen">
        <MobileNotSupportedBanner />
        {/* Top nav */}
        <nav className="flex justify-end px-6 pt-4">
          <Link
            href="/login"
            className="inline-block bg-primary text-primary-content font-sans text-sm font-medium px-5 py-2.5 rounded-md hover:opacity-90 transition-opacity"
          >
            Log in
          </Link>
        </nav>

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
            Start reading real books in a new language.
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
              Click a word you don&apos;t know. Its meaning appears in a card below.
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
              just reading. Free to start, 50 pages a month. Built for desktop
              browsers; mobile is on the roadmap.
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

            <p className="mt-4 font-sans text-sm text-accent">
              Already have an account?{' '}
              <Link
                href="/login"
                className="text-primary hover:text-secondary transition-colors"
              >
                Log in
              </Link>
            </p>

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
