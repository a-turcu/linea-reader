import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { translationRateLimit } from '@/lib/rateLimit';
import { alignSentencesBatch } from '@/lib/translation/llmAlign';
import { logUsage } from '@/lib/db/usage-actions';
import { detectIdiomsBatch } from '@/lib/translation/detectIdioms';
import type {
  AlignSentencesRequest,
  AlignSentencesResponse,
  GroqUsage,
} from '@/types/translation';

export const maxDuration = 300;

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
  if (!apiKey) {
    return NextResponse.json(
      { error: 'GROQ_API_KEY not configured' },
      { status: 503 }
    );
  }

  const logContext = book_title ? ` [${book_title} p${page_number}]` : '';
  console.log(`LLM alignment: ${sentences.length} sentences${logContext}`);

  try {
    const startTime = performance.now();

    const alignInput = sentences.map(s => ({
      srcTokens: s.src_tokens,
      tgtTokens: s.tgt_tokens,
      sourceLang: source_lang,
    }));

    const idiomInput = sentences.map(s => ({
      srcTokens: s.src_tokens,
      sourceLang: source_lang,
      translation: s.translation,
    }));

    const [results, idiomResults] = await Promise.all([
      alignSentencesBatch(apiKey, alignInput),
      detectIdiomsBatch(apiKey, idiomInput),
    ]);

    const totalMs = performance.now() - startTime;
    const avgMs = Math.round(totalMs / sentences.length);

    console.log(
      `LLM alignment + idiom detection done: ${sentences.length} sentences in ${Math.round(totalMs)}ms (${avgMs}ms/sent)${logContext}`
    );

    // Aggregate usage across all sentence alignments
    const aggregatedUsage: GroqUsage = results.reduce(
      (acc, r) => ({
        promptTokens: acc.promptTokens + r.usage.promptTokens,
        completionTokens: acc.completionTokens + r.usage.completionTokens,
        totalTokens: acc.totalTokens + r.usage.totalTokens,
        model: r.usage.model,
      }),
      { promptTokens: 0, completionTokens: 0, totalTokens: 0, model: '' }
    );

    // Log aggregated usage (fire-and-forget)
    if (aggregatedUsage.totalTokens > 0) {
      logUsage(user.id, 'align', aggregatedUsage, user.email).catch(err =>
        console.error('Failed to log usage:', err)
      );
    }

    const allWarnings: string[] = [];
    for (const r of results) {
      if (r.warnings) {
        allWarnings.push(...r.warnings);
      }
    }

    const response: AlignSentencesResponse = {
      alignments: results.map((r, i) => ({
        original: sentences[i].original,
        t4t_alignments: r.alignment,
        idioms: idiomResults[i],
      })),
      timing: {
        llm_ms: Math.round(totalMs),
        alignment_ms: Math.round(totalMs),
        sentence_split_ms: 0,
        total_ms: Math.round(totalMs),
      },
      ...(allWarnings.length > 0 ? { warnings: allWarnings } : {}),
    };

    return NextResponse.json(response);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('LLM alignment error:', message);
    return NextResponse.json(
      { error: `Alignment failed: ${message}` },
      { status: 502 }
    );
  }
}
