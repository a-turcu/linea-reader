import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { translationRateLimit } from '@/lib/rateLimit';
import { detectIdiomsBatch } from '@/lib/translation/detectIdioms';
import { mergeIdiomGroups } from '@/lib/alignmentUtils';
import { IDIOM_DETECTION_ENABLED } from '@/lib/featureFlags';
import type {
  DetectIdiomsRequest,
  DetectIdiomsResponse,
  AlignmentGroup,
  AlignmentPairInfo,
  SerializedAlignmentGroup,
} from '@/types/translation';

export const maxDuration = 300;

function deserializeGroups(
  serialized: (SerializedAlignmentGroup | null)[]
): AlignmentGroup[] {
  return serialized.map(g => {
    if (!g) return null as unknown as AlignmentGroup;
    return {
      ...g,
      pairInfo: g.pairInfo
        ? new Map(Object.entries(g.pairInfo)) as Map<string, AlignmentPairInfo>
        : undefined,
    };
  });
}

function serializeGroups(
  groups: AlignmentGroup[]
): (SerializedAlignmentGroup | null)[] {
  return groups.map(g => {
    if (!g) return null;
    return {
      ...g,
      pairInfo: g.pairInfo ? Object.fromEntries(g.pairInfo) : undefined,
    };
  });
}

export async function POST(request: NextRequest) {
  // Idiom detection is disabled in beta via feature flag.
  if (!IDIOM_DETECTION_ENABLED) {
    return NextResponse.json(
      { error: 'Idiom detection is disabled' },
      { status: 503 }
    );
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // Rate limit (skip gracefully if Redis is unavailable)
  try {
    const { success, remaining, reset } = await translationRateLimit.limit(user.id);
    if (!success) {
      return NextResponse.json(
        { error: 'Rate limit exceeded. Try again later.' },
        {
          status: 429,
          headers: {
            'X-RateLimit-Remaining': remaining.toString(),
            'X-RateLimit-Reset': reset.toString(),
          },
        }
      );
    }
  } catch (err) {
    console.error('Rate limit check failed, proceeding without:', err);
  }

  let body: DetectIdiomsRequest;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON in request body' },
      { status: 400 }
    );
  }

  const { sentences, source_lang, alignment_groups } = body;

  if (!sentences || !Array.isArray(sentences) || sentences.length === 0) {
    return NextResponse.json(
      { error: 'Missing or empty sentences array' },
      { status: 400 }
    );
  }

  if (!source_lang) {
    return NextResponse.json(
      { error: 'Missing required field: source_lang' },
      { status: 400 }
    );
  }

  if (!alignment_groups || alignment_groups.length !== sentences.length) {
    return NextResponse.json(
      { error: 'alignment_groups must match sentences array length' },
      { status: 400 }
    );
  }

  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: 'GROQ_API_KEY not configured' },
      { status: 503 }
    );
  }

  try {
    const startTime = performance.now();

    const idiomResults = await detectIdiomsBatch(apiKey, sentences.map(s => ({
      srcTokens: s.src_tokens,
      sourceLang: source_lang,
      translation: s.translation,
    })));

    const totalMs = performance.now() - startTime;

    const response: DetectIdiomsResponse = {
      alignments: sentences.map((s, i) => {
        let groups = deserializeGroups(alignment_groups[i]);
        const idioms = idiomResults[i] ?? [];
        if (idioms.length > 0) {
          groups = mergeIdiomGroups(groups, idioms);
        }
        return {
          original: s.original,
          alignment_groups: serializeGroups(groups),
          idioms: idiomResults[i],
        };
      }),
      timing: {
        llm_ms: Math.round(totalMs),
        alignment_ms: 0,
        sentence_split_ms: 0,
        total_ms: Math.round(totalMs),
      },
    };

    return NextResponse.json(response);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('Idiom detection error:', message);
    return NextResponse.json(
      { error: `Idiom detection failed: ${message}` },
      { status: 502 }
    );
  }
}
