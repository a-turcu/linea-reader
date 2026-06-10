import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import DemoSurface from './components/DemoSurface';
import CTAButton from './components/CTAButton';
import Logo from '@/components/Logo';
import MobileNotSupportedBanner from '@/components/MobileNotSupportedBanner';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Linea - Read Closer',
  description:
    'Import your own content. Click words you don\'t know. Linea remembers what you\'ve learned so you can focus on what you haven\'t.',
  alternates: {
    canonical: 'https://www.readlinea.com',
  },
  robots: {
    index: true,
    follow: true,
  },
  openGraph: {
    title: 'Linea — Read Closer',
    description:
      'Import your own content. Click words you don\'t know. Linea remembers what you\'ve learned.',
    url: 'https://www.readlinea.com',
    siteName: 'Linea',
    type: 'website',
    images: [{ url: '/branding/og-image.png', width: 1200, height: 630, alt: 'Linea — Read Closer' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Linea — Read Closer',
    description:
      'Import your own content. Click words you don\'t know. Linea remembers what you\'ve learned.',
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
              'A reading app that helps you read content in a new language, one word at a time. Click any word to unpack its meaning, and Linea tracks what you\'ve learned. Supports Dutch, Italian, French, German, and Spanish.',
            applicationCategory: 'EducationalApplication',
            operatingSystem: 'Web',
            offers: {
              '@type': 'Offer',
              price: '0',
              priceCurrency: 'USD',
              description: 'Free tier',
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
            <span className="font-sans text-[11px] font-medium text-secondary/50 tracking-[0.08em] uppercase">
              Open Beta
            </span>
          </div>
          <p className="font-sans text-base text-secondary max-w-md mx-auto">
            Your content, one word at a time.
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
              Import articles, docs, or books. Click what you don&apos;t know.
            </p>
            <p className="font-literata text-[15px] text-base-content/70">
              Linea doesn&apos;t hand you the answer: it asks what you think first.
            </p>
            <p className="font-literata text-[15px] text-base-content/70">
              You reach for the meaning. The pause is where the learning happens.
            </p>
            <p className="font-literata text-[15px] text-base-content/70">
              No crutches. No instant answers. You work for the meaning - that&apos;s the point.
            </p>
          </div>
        </section>

        {/* Zone 4: CTA */}
        <section className="pb-12">
          <CTAButton />
        </section>

        {/* Zone 5: Research */}
        <section className="pb-16 px-6">
          <div className="max-w-md mx-auto">
            <p className="font-sans text-[11px] font-medium text-secondary text-center tracking-[0.08em] uppercase mb-6">
              Why it works
            </p>
            <div className="space-y-5">
              <div>
                <p className="font-sans text-sm font-medium text-base-content">
                  Active recall over passive lookup
                </p>
                <p className="font-sans text-sm text-secondary/60 mt-0.5 leading-relaxed">
                  Retrieving meaning before seeing the answer doubles long-term retention.&ensp;
                  <span className="text-secondary/50">Roediger &amp; Karpicke, 2006</span>
                </p>
              </div>
              <div>
                <p className="font-sans text-sm font-medium text-base-content">
                  L2 first, translation last
                </p>
                <p className="font-sans text-sm text-secondary/60 mt-0.5 leading-relaxed">
                  Monolingual definitions build deeper word knowledge.&ensp;
                  Instant translations aid short-term comprehension but hinder lasting retention.&ensp;
                  <span className="text-secondary/50">Knight, 1994; Laufer &amp; Hadar, 1997</span>
                </p>
              </div>
              <div>
                <p className="font-sans text-sm font-medium text-base-content">
                  Progressive disclosure
                </p>
                <p className="font-sans text-sm text-secondary/60 mt-0.5 leading-relaxed">
                  Revealing information in stages reduces cognitive overload and improves learning efficiency.&ensp;
                  <span className="text-secondary/50">Sweller, 1988</span>
                </p>
              </div>
              <div>
                <p className="font-sans text-sm font-medium text-base-content">
                  Deep context through etymology
                </p>
                <p className="font-sans text-sm text-secondary/60 mt-0.5 leading-relaxed">
                  Understanding word origins and cultural roots builds richer mental models and better recall.&ensp;
                  <span className="text-secondary/50">Schmitt &amp; Zimmerman, 2022</span>
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Zone 6: Closer */}
        <section className="border-t border-base-300 pt-12 pb-16 px-6">
          <div className="max-w-2xl mx-auto text-center">
            <p className="font-sans text-sm text-secondary mb-6">
              Import articles, documents, or books. Click words you don&apos;t know. Linea remembers
              what you&apos;ve learned so you can focus on what you haven&apos;t.
               Free to start. Import your first pages and experiment. Built for desktop browsers;
              mobile is on the roadmap.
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
