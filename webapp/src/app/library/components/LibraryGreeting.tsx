'use client';

import { useState, useEffect, useMemo } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useSettingsStore } from '@/store/settingsStore';

// Greetings in the language being learned — [before_name, after_name]
const GREETINGS_BY_LANG: Record<string, { withName: [string, string][]; generic: string[] }> = {
  nl: {
    withName: [
      ['Hoi ', ', klaar om te lezen?'],
      ['Welkom terug, ', '!'],
      ['Fijn je te zien, ', '.'],
      ['Veel leesplezier, ', '!'],
      ['Wat lezen we vandaag, ', '?'],
      ['Lees verder, ', '.'],
      ['Nog een bladzijde, ', '?'],
      ['Nieuwe woorden wachten, ', '.'],
    ],
    generic: [
      'Klaar om te lezen?',
      'Welkom terug!',
      'Veel leesplezier!',
      'Wat lezen we vandaag?',
      'Lees verder.',
      'Nog een bladzijde?',
      'Nieuwe woorden wachten.',
    ],
  },
  it: {
    withName: [
      ['Ciao ', ', pronto a leggere?'],
      ['Bentornato, ', '!'],
      ['Buona lettura, ', '!'],
      ['Cosa leggiamo oggi, ', '?'],
      ['Continua a leggere, ', '.'],
      ['Ancora una pagina, ', '?'],
      ['Nuove parole ti aspettano, ', '.'],
    ],
    generic: [
      'Pronto a leggere?',
      'Bentornato!',
      'Buona lettura!',
      'Cosa leggiamo oggi?',
      'Continua a leggere.',
      'Ancora una pagina?',
      'Nuove parole ti aspettano.',
    ],
  },
  de: {
    withName: [
      ['Hallo ', ', bereit zu lesen?'],
      ['Willkommen zurück, ', '!'],
      ['Viel Spaß beim Lesen, ', '!'],
      ['Was lesen wir heute, ', '?'],
      ['Lies weiter, ', '.'],
      ['Noch eine Seite, ', '?'],
      ['Neue Wörter warten, ', '.'],
    ],
    generic: [
      'Bereit zu lesen?',
      'Willkommen zurück!',
      'Viel Spaß beim Lesen!',
      'Was lesen wir heute?',
      'Lies weiter.',
      'Noch eine Seite?',
      'Neue Wörter warten.',
    ],
  },
  fr: {
    withName: [
      ['Salut ', ', prêt à lire ?'],
      ['Bon retour, ', ' !'],
      ['Bonne lecture, ', ' !'],
      ['Qu\'est-ce qu\'on lit aujourd\'hui, ', ' ?'],
      ['Continue à lire, ', '.'],
      ['Encore une page, ', ' ?'],
      ['De nouveaux mots t\'attendent, ', '.'],
    ],
    generic: [
      'Prêt à lire ?',
      'Bon retour !',
      'Bonne lecture !',
      'Qu\'est-ce qu\'on lit aujourd\'hui ?',
      'Continue à lire.',
      'Encore une page ?',
      'De nouveaux mots t\'attendent.',
    ],
  },
  es: {
    withName: [
      ['Hola ', ', ¿listo para leer?'],
      ['Bienvenido de vuelta, ', '!'],
      ['Buena lectura, ', '!'],
      ['¿Qué leemos hoy, ', '?'],
      ['Sigue leyendo, ', '.'],
      ['¿Una página más, ', '?'],
      ['Nuevas palabras te esperan, ', '.'],
    ],
    generic: [
      '¿Listo para leer?',
      '¡Bienvenido de vuelta!',
      '¡Buena lectura!',
      '¿Qué leemos hoy?',
      'Sigue leyendo.',
      '¿Una página más?',
      'Nuevas palabras te esperan.',
    ],
  },
};

const CHAR_DELAY = 28;

export default function LibraryGreeting() {
  const [name, setName] = useState<string | null | undefined>(undefined); // undefined = loading
  const [charIndex, setCharIndex] = useState(0);
  const [greetingSeed] = useState(() => Math.random());
  const sourceLanguage = useSettingsStore(s => s.sourceLanguage);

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

  // Pick greeting when name loads or language changes
  const greeting = useMemo(() => {
    if (name === undefined) return null; // still loading
    const lang = GREETINGS_BY_LANG[sourceLanguage] ?? GREETINGS_BY_LANG.nl;
    if (name) {
      const [before, after] = lang.withName[Math.floor(greetingSeed * lang.withName.length)];
      return { before, name, after };
    }
    return { before: lang.generic[Math.floor(greetingSeed * lang.generic.length)], name: null, after: '' };
  }, [name, sourceLanguage, greetingSeed]);

  // Reset typewriter when greeting changes
  const [prevGreeting, setPrevGreeting] = useState(greeting);
  if (prevGreeting !== greeting) {
    setPrevGreeting(greeting);
    setCharIndex(0);
  }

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
