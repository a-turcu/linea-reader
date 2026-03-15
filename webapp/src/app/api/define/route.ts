import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { translationRateLimit } from '@/lib/rateLimit';
import { defineWord, defineExpression } from '@/lib/translation/defineWord';
import { logUsage } from '@/lib/db/usage-actions';
import type { DefineRequest } from '@/types/definition';

export const maxDuration = 60;

export async function POST(request: NextRequest) {
  // Auth check
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // Rate limit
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

  let body: DefineRequest;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON in request body' },
      { status: 400 }
    );
  }

  const { sourceText, alignedText, sourceLang, type, sentenceContext, sentenceTranslation } = body;

  if (!sourceText || !alignedText || !sourceLang || !type || !sentenceContext || !sentenceTranslation) {
    return NextResponse.json(
      { error: 'Missing required fields: sourceText, alignedText, sourceLang, type, sentenceContext, sentenceTranslation' },
      { status: 400 }
    );
  }

  if (type !== 'word' && type !== 'expression') {
    return NextResponse.json(
      { error: 'Invalid type: must be "word" or "expression"' },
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

  console.log(`LLM define: ${type} "${sourceText}" [${sourceLang}]`);

  try {
    const result = type === 'word'
      ? await defineWord(apiKey, sourceText, alignedText, sourceLang, sentenceContext, sentenceTranslation)
      : await defineExpression(apiKey, sourceText, alignedText, sourceLang, sentenceContext, sentenceTranslation);

    // Log usage (fire-and-forget)
    logUsage(user.id, 'define', result.usage, user.email).catch(err =>
      console.error('Failed to log usage:', err)
    );

    return NextResponse.json(result.definition);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('LLM define error:', message);
    return NextResponse.json(
      { error: `Definition failed: ${message}` },
      { status: 502 }
    );
  }
}
