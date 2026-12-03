'use client';

import { useRouter } from 'next/navigation';
import type { SampleLang } from '@/types/sample';
import { GITHUB_URL, SAMPLE_SOURCES, sampleBookId, sampleLangFromId } from '@/lib/samples/config';

const LITERATA = 'var(--font-literata), Georgia, serif';
const languageName = new Intl.DisplayNames(['en'], { type: 'language' });

function GitHubLink() {
  return (
    <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-primary">
      GitHub
    </a>
  );
}

export function SampleBanner({ bookId, title, author }: { bookId: string; title: string; author?: string }) {
  const router = useRouter();
  const lang = sampleLangFromId(bookId) ?? '';

  return (
    <div className="px-8 pt-10 -mb-12 max-w-[64ch] mx-auto">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="font-sans text-[11px] font-medium uppercase tracking-[0.08em] text-primary">Sample excerpt</p>
          <h1 className="text-2xl leading-tight mt-1" style={{ fontFamily: LITERATA }}>{title}</h1>
          {author && <p className="font-sans text-sm text-base-content/60 mt-1">{author}</p>}
        </div>
        <label className="shrink-0">
          <span className="sr-only">Sample language</span>
          <select
            className="select select-sm select-bordered font-sans"
            value={lang}
            onChange={e => router.push(`/reader?bookId=${sampleBookId(e.target.value as SampleLang)}`)}
          >
            {SAMPLE_SOURCES.map(s => (
              <option key={s.lang} value={s.lang}>{languageName.of(s.lang)}</option>
            ))}
          </select>
        </label>
      </div>
      <p className="font-sans text-xs text-base-content/60 mt-4 pb-4 border-b border-base-300">
        This is a short sample. Click any word for a learner&apos;s-dictionary card. The full app lets you import your
        own books with your own Groq key and runs locally — get it on <GitHubLink />.
      </p>
    </div>
  );
}

export function SampleEndNote() {
  return (
    <div className="px-8 -mt-12 pb-16 max-w-[64ch] mx-auto font-sans text-sm text-base-content/70 text-center">
      <p className="pt-6 border-t border-base-300">
        End of sample. To keep reading, or to read your own books, run the full app locally — it&apos;s on <GitHubLink />.
      </p>
    </div>
  );
}
