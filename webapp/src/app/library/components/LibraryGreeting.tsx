'use client';

import { useState, useEffect, useMemo } from 'react';
import { createClient } from '@/lib/supabase/client';

const GREETINGS_WITH_NAME: [string, string][] = [
  ['Hey ', ', ready to read?'],
  ['Welcome back, ', '!'],
  ['Good to see you, ', '.'],
  ['Happy reading, ', '!'],
  ['What are we reading today, ', '?'],
  ['Pick up where you left off, ', '.'],
  ['Your books missed you, ', '.'],
  ['Another chapter awaits, ', '.'],
  ['Dive back in, ', '.'],
  ['One more page, ', '?'],
  ["Let's keep reading, ", '.'],
  ['New words await, ', '.'],
  ['Time to read, ', '.'],
  ['Every page counts, ', '.'],
  ['The next chapter is calling, ', '.'],
  ['Every sentence teaches something, ', '.'],
];

const GREETINGS_GENERIC = [
  'Ready to read?',
  'Welcome back!',
  'Happy reading!',
  'What are we reading today?',
  'Pick up where you left off.',
  'Another chapter awaits.',
  'Dive back in.',
  'One more page?',
  'New words await.',
  'Time to read.',
  'Every page counts.',
  'The next chapter is calling.',
  'Every sentence teaches something.',
];

const CHAR_DELAY = 28;

export default function LibraryGreeting() {
  const [name, setName] = useState<string | null | undefined>(undefined); // undefined = loading
  const [charIndex, setCharIndex] = useState(0);

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (user) {
        setName(user.user_metadata?.first_name || user.user_metadata?.full_name?.split(/\s+/)[0] || null);
      } else {
        setName(null);
      }
    });
  }, []);

  // Pick greeting once per mount (stable across re-renders)
  const greeting = useMemo(() => {
    if (name === undefined) return null; // still loading
    if (name) {
      const [before, after] = GREETINGS_WITH_NAME[Math.floor(Math.random() * GREETINGS_WITH_NAME.length)];
      return { before, name, after };
    }
    return { before: GREETINGS_GENERIC[Math.floor(Math.random() * GREETINGS_GENERIC.length)], name: null, after: '' };
  }, [name]);

  const fullText = greeting ? greeting.before + (greeting.name ?? '') + greeting.after : '';

  // Stream characters
  useEffect(() => {
    if (!fullText) return;
    if (charIndex >= fullText.length) return;
    const timer = setTimeout(() => setCharIndex(i => i + 1), CHAR_DELAY);
    return () => clearTimeout(timer);
  }, [fullText, charIndex]);

  if (!greeting) return null;

  const visibleText = fullText.slice(0, charIndex);
  const done = charIndex >= fullText.length;

  // Split visibleText into before/name/after segments
  const beforeLen = greeting.before.length;
  const nameLen = greeting.name?.length ?? 0;

  const visibleBefore = visibleText.slice(0, Math.min(charIndex, beforeLen));
  const visibleName = charIndex > beforeLen ? visibleText.slice(beforeLen, Math.min(charIndex, beforeLen + nameLen)) : '';
  const visibleAfter = charIndex > beforeLen + nameLen ? visibleText.slice(beforeLen + nameLen) : '';

  return (
    <p className="text-base-content/60 text-lg font-medium mb-4" style={{ fontFamily: 'var(--font-literata), Georgia, serif' }}>
      {visibleBefore}
      {visibleName && <span className="text-primary">{visibleName}</span>}
      {visibleAfter}
      {!done && <span className="animate-pulse ml-0.5 inline-block w-[2px] h-[0.9em] bg-current align-text-bottom" />}
    </p>
  );
}
