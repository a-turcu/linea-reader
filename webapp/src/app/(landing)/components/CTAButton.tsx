'use client';

import Link from 'next/link';
import { trackEvent } from '@/lib/analytics';

export default function CTAButton() {
  return (
    <div className="text-center">
      <Link
        href="/signup"
        className="inline-block bg-primary text-primary-content font-sans text-sm font-medium px-5 py-2.5 rounded-md hover:opacity-90 transition-opacity"
        onClick={() => trackEvent('cta_clicked')}
      >
        Start reading
      </Link>
      <p className="mt-2 font-sans text-xs text-accent">
        Free — 50 pages/month
      </p>
    </div>
  );
}
