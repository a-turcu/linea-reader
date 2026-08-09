'use client';

import Link from 'next/link';

export default function CTAButton() {
  return (
    <div className="text-center">
      <Link
        href="/library"
        className="inline-block bg-primary text-primary-content font-sans text-sm font-medium px-5 py-2.5 rounded-md hover:opacity-90 transition-opacity"
      >
        Start reading
      </Link>
    </div>
  );
}
