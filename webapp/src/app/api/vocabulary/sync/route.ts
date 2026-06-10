import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { db } from '@/lib/db/drizzle';
import { wordEncounters } from '@/lib/db/schema';
import { sql } from 'drizzle-orm';

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const { entries } = body as { entries?: Array<Record<string, unknown>> };
  if (!Array.isArray(entries) || entries.length === 0) {
    return NextResponse.json({ error: '"entries" must be a non-empty array' }, { status: 400 });
  }

  for (const entry of entries) {
    if (!entry.lemma || !entry.language || !entry.translation) {
      return NextResponse.json({ error: 'Each entry requires lemma, language, and translation' }, { status: 400 });
    }
  }

  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const synced: Array<{ id: string; translation: string; serverTimestamp: number }> = [];

  try {
    for (const entry of entries) {
      const now = new Date();
      const result = await db.insert(wordEncounters)
        .values({
          userId: user.id,
          lemma: entry.lemma as string,
          language: entry.language as string,
          translation: entry.translation as string,
          surfaceForm: (entry.surfaceForm as string) || (entry.lemma as string),
          type: (entry.type as string) || 'word',
          encounterCount: 1,
          lookupCount: (entry.lookupCount as number) || 1,
          bookIds: [],
          firstSeen: entry.firstSeen ? new Date(entry.firstSeen as number) : now,
          lastSeen: entry.lastSeen ? new Date(entry.lastSeen as number) : now,
          lastLookup: now,
          lastContext: (entry.lastContext as string) || null,
        })
        .onConflictDoUpdate({
          target: [wordEncounters.userId, wordEncounters.lemma, wordEncounters.language, wordEncounters.translation],
          set: {
            lookupCount: sql`GREATEST(${wordEncounters.lookupCount}, EXCLUDED.lookup_count)`,
            lastSeen: sql`GREATEST(${wordEncounters.lastSeen}, EXCLUDED.last_seen)`,
            lastLookup: sql`GREATEST(${wordEncounters.lastLookup}, EXCLUDED.last_lookup)`,
            lastContext: sql`EXCLUDED.last_context`,
            updatedAt: now,
          },
        })
        .returning({ id: wordEncounters.id });

      synced.push({
        id: result[0].id,
        translation: entry.translation as string,
        serverTimestamp: now.getTime(),
      });
    }
  } catch (err) {
    console.error('[Sync] DB error:', err);
    return NextResponse.json({ error: 'Sync failed' }, { status: 500 });
  }

  return NextResponse.json({ synced });
}
