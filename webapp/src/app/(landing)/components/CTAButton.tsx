'use client';

import Link from 'next/link';
import { useLandingLang } from './landingLangStore';

export default function CTAButton() {
  const lang = useLandingLang(s => s.lang);
  return (
    <div className="text-center">
      <Link
        href={`/reader?bookId=sample-${lang}`}
        className="inline-block bg-primary text-primary-content font-sans text-sm font-medium px-5 py-2.5 rounded-md hover:opacity-90 transition-opacity"
      >
        Start reading
      </Link>
    </div>
  );
}
