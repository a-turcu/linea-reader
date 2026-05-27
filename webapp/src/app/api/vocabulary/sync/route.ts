import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { db } from '@/lib/db/drizzle';
import { wordEncounters } from '@/lib/db/schema';
import { sql } from 'drizzle-orm';

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { entries } = await request.json() as {
    entries: Array<{
      id?: string;
      lemma: string;
      language: string;
      translation: string;
      surfaceForm: string;
      type?: string;
      lastContext?: string;
      lookupCount?: number;
      firstSeen?: number;
      lastSeen?: number;
    }>;
  };

  const synced: Array<{ id: string; translation: string; serverTimestamp: number }> = [];

  for (const entry of entries) {
    const now = new Date();
    const result = await db.insert(wordEncounters)
      .values({
        userId: user.id,
        lemma: entry.lemma,
        language: entry.language,
        translation: entry.translation,
        surfaceForm: entry.surfaceForm,
        type: entry.type || 'word',
        encounterCount: 1,
        lookupCount: entry.lookupCount || 1,
        bookIds: [],
        firstSeen: entry.firstSeen ? new Date(entry.firstSeen) : now,
        lastSeen: entry.lastSeen ? new Date(entry.lastSeen) : now,
        lastLookup: now,
        lastContext: entry.lastContext || null,
      })
      .onConflictDoUpdate({
        target: [wordEncounters.userId, wordEncounters.lemma, wordEncounters.language, wordEncounters.translation],
        set: {
          lookupCount: sql`EXCLUDED.lookup_count`,
          lastSeen: sql`EXCLUDED.last_seen`,
          lastContext: sql`EXCLUDED.last_context`,
          updatedAt: now,
        },
      })
      .returning({ id: wordEncounters.id });

    synced.push({
      id: result[0].id,
      translation: entry.translation,
      serverTimestamp: now.getTime(),
    });
  }

  return NextResponse.json({ synced });
}
