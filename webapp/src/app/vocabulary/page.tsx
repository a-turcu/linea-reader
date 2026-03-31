'use client';

import { useRouter } from 'next/navigation';
import VocabularyContent from './VocabularyContent';

export default function VocabularyPage() {
  const router = useRouter();

  return (
    <div className="min-h-screen bg-base-100 overflow-y-scroll">
      <VocabularyContent onNavigateToLibrary={() => router.push('/library')} />
    </div>
  );
}
