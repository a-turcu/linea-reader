import type { Metadata } from 'next';
import Image from 'next/image';
import DemoSurface from './components/DemoSurface';
import CTAButton from './components/CTAButton';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Linea — Subtitles for Reading',
  description:
    'Start reading real books in a new language. Linea provides sentence-level translations and word-level alignments for Dutch, Italian, French, German, and Spanish texts, adapting to what you know.',
  openGraph: {
    title: 'Linea — Subtitles for Reading',
    description:
      'Start reading real books in a new language. Translations and word alignments that adapt to what you know.',
    url: 'https://readlinea.com',
    siteName: 'Linea',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Linea — Subtitles for Reading',
    description:
      'Start reading real books in a new language. Translations and word alignments that adapt to what you know.',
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
            url: 'https://readlinea.com',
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
        {/* Zone 1: Title Block */}
        <section className="pt-16 md:pt-24 pb-12 text-center px-6">
          <div className="flex justify-center mb-6">
            <Image
              src="/branding/icon_black.svg"
              alt="Linea"
              width={48}
              height={48}
              className="rounded-xl"
            />
          </div>
          <h1 className="font-literata text-[32px] md:text-5xl tracking-[-0.01em] text-base-content mb-3">
            Subtitles for reading
          </h1>
          <p className="font-sans text-base text-secondary max-w-md mx-auto">
            Start reading real books in a new language.
          </p>
        </section>

        {/* Zone 2+3: Demo Surface */}
        <section className="pb-12 px-4">
          <DemoSurface />
        </section>

        {/* Zone 4: CTA */}
        <section className="pb-16">
          <CTAButton />
        </section>

        {/* Zone 5: Closer */}
        <section className="border-t border-base-300 pt-12 pb-16 px-6">
          <div className="max-w-2xl mx-auto text-center">
            <p className="font-sans text-sm text-secondary mb-6">
              LLM-powered translations and word-level alignments that adapt to
              what you know. Import any EPUB or text file and start reading with
              full vocabulary support — no flashcards, no exercises, just reading.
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
