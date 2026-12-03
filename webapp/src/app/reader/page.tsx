'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import Reader from './components/Reader';

function ReaderContent() {
  const searchParams = useSearchParams();
  const bookId = searchParams.get('bookId');

  if (!bookId) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p className="text-error">No book ID provided</p>
      </div>
    );
  }

  return <Reader key={bookId} bookId={bookId} />;
}

export default function ReaderPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen flex items-center justify-center">
        <span className="loading loading-spinner loading-lg"></span>
      </div>
    }>
      <ReaderContent />
    </Suspense>
  );
}
