import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { translationRateLimit } from '@/lib/rateLimit';
import { detectIdiomsBatch } from '@/lib/translation/detectIdioms';
import { convertSimAlignToGroups, mergeIdiomGroups } from '@/lib/alignmentUtils';
import { IDIOM_DETECTION_ENABLED } from '@/lib/featureFlags';
import type {
  AlignSentencesRequest,
  AlignSentencesResponse,
  RawAlignment,
} from '@/types/translation';

const HETZNER_SERVER_URL = process.env.HETZNER_SERVER_URL;
const ALIGN_MAX_RETRIES = 2;
const ALIGN_RETRY_DELAY_MS = 1000;

export const maxDuration = 300;

interface HetznerAlignResponse {
  alignments: { original: string; alignments: RawAlignment }[];
  timing?: { alignment_ms: number; total_ms: number };
}

async function fetchAlignments(
  sentences: AlignSentencesRequest['sentences'],
  source_lang: string,
  book_title?: string,
  page_number?: number,
): Promise<HetznerAlignResponse | null> {
  const body = JSON.stringify({
    sentences: sentences.map(s => ({
      original: s.original,
      translation: s.translation,
      src_tokens: s.src_tokens,
      tgt_tokens: s.tgt_tokens,
    })),
    source_lang,
    target_lang: 'en',
    book_title,
    page_number,
  });

  for (let attempt = 0; attempt <= ALIGN_MAX_RETRIES; attempt++) {
    if (attempt > 0) {
      await new Promise(resolve => setTimeout(resolve, ALIGN_RETRY_DELAY_MS));
    }

    try {
      const resp = await fetch(`${HETZNER_SERVER_URL}/align-sentences`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
      });

      if (resp.ok) {
        return await resp.json() as HetznerAlignResponse;
      }

      const errText = await resp.text().catch(() => '');
      console.error(`Alignment server error (attempt ${attempt + 1}): ${resp.status} ${errText.slice(0, 200)}`);
    } catch (error) {
      console.error(`Alignment server unreachable (attempt ${attempt + 1}):`, error instanceof Error ? error.message : error);
    }
  }

  return null;
}

export async function POST(request: NextRequest) {
  // Auth check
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

  let body: AlignSentencesRequest;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON in request body' },
      { status: 400 }
    );
  }

  const { sentences, source_lang, book_title, page_number } = body;
  // Idiom detection is disabled in beta via feature flag. Force-skip regardless
  // of client request so old clients don't trigger idiom work.
  const skip_idioms = IDIOM_DETECTION_ENABLED ? body.skip_idioms : true;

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

  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey && !skip_idioms) {
    return NextResponse.json(
      { error: 'GROQ_API_KEY not configured' },
      { status: 503 }
    );
  }

  if (!HETZNER_SERVER_URL) {
    return NextResponse.json(
      { error: 'HETZNER_SERVER_URL not configured' },
      { status: 503 }
    );
  }

  try {
    const startTime = performance.now();

    // SimAlign alignment via Hetzner server (with retry)
    const alignPromise = fetchAlignments(sentences, source_lang, book_title, page_number);

    // LLM idiom detection (skip if skip_idioms flag is set for Phase 1 align-only)
    const idiomPromise = skip_idioms
      ? Promise.resolve(sentences.map(() => [] as { indices: number[] }[]))
      : detectIdiomsBatch(apiKey!, sentences.map(s => ({
          srcTokens: s.src_tokens,
          sourceLang: source_lang,
          translation: s.translation,
        })));

    const [alignData, idiomResults] = await Promise.all([alignPromise, idiomPromise]);

    const totalMs = performance.now() - startTime;

    const response: AlignSentencesResponse = {
      alignments: sentences.map((s, i) => {
        const rawAlignment = alignData?.alignments[i]?.alignments ?? { fwd: [], primary: [], graded: [] };
        let groups = convertSimAlignToGroups(rawAlignment, s.src_tokens, s.tgt_tokens);
        const idioms = idiomResults[i] ?? [];
        if (idioms.length > 0) {
          groups = mergeIdiomGroups(groups, idioms);
        }
        const serializedGroups = groups.map(g => {
          if (!g) return null;
          return {
            ...g,
            pairInfo: g.pairInfo ? Object.fromEntries(g.pairInfo) : undefined,
          };
        });
        return {
          original: s.original,
          alignment_groups: serializedGroups,
          idioms: skip_idioms ? undefined : idiomResults[i],
        };
      }),
      timing: {
        llm_ms: 0,
        alignment_ms: alignData?.timing?.alignment_ms ?? 0,
        sentence_split_ms: 0,
        total_ms: Math.round(totalMs),
      },
      ...(!alignData ? { warnings: ['Alignment server unavailable — returning translations without word alignments'] } : {}),
    };

    return NextResponse.json(response);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('Alignment error:', message);
    return NextResponse.json(
      { error: `Alignment failed: ${message}` },
      { status: 502 }
    );
  }
}
