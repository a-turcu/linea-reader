import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { translationRateLimit } from '@/lib/rateLimit';
import { defineWord, defineUnalignedWord, defineExpression } from '@/lib/translation/defineWord';
import { logUsage } from '@/lib/db/usage-actions';
import { lemmatize } from '@/lib/lemmatize';
import { getCachedDefinition, cacheDefinition, getCachedExpressionDefinition, cacheExpressionDefinition } from '@/lib/definitionCache';
import { resolveGroqApiKey } from '@/lib/apiKeyServer';
import type { DefineRequest } from '@/types/definition';

export const maxDuration = 60;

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

  if (!sourceText || !sourceLang || !type || !sentenceContext || !sentenceTranslation) {
    return NextResponse.json(
      { error: 'Missing required fields: sourceText, sourceLang, type, sentenceContext, sentenceTranslation' },
      { status: 400 }
    );
  }

  if (type !== 'word' && type !== 'expression') {
    return NextResponse.json(
      { error: 'Invalid type: must be "word" or "expression"' },
      { status: 400 }
    );
  }

  const apiKey = resolveGroqApiKey(request);
  if (!apiKey) {
    return NextResponse.json(
      { error: 'GROQ_API_KEY not configured' },
      { status: 503 }
    );
  }

  console.log(`LLM define: ${type} "${sourceText}" [${sourceLang}]`);

  try {
    if (type === 'expression') {
      const cached = await getCachedExpressionDefinition(sourceText, sourceLang);
      if (cached) {
        console.log(`Expression cache hit: "${sourceText}" [${sourceLang}]`);
        return NextResponse.json(cached);
      }

      const result = await defineExpression(apiKey, sourceText, alignedText!, sourceLang, sentenceContext, sentenceTranslation);

      logUsage(user.id, 'define', result.usage, user.email).catch(err =>
        console.error('Failed to log usage:', err)
      );

      cacheExpressionDefinition(sourceText, sourceLang, result.definition).catch(err =>
        console.error('Failed to cache expression definition:', err)
      );

      return NextResponse.json(result.definition);
    }

    // Unaligned word — no cache, use dedicated prompt
    if (!alignedText) {
      const lemma = await lemmatize(sourceText, sourceLang);
      const result = await defineUnalignedWord(apiKey, sourceText, sourceLang, sentenceContext, sentenceTranslation);

      logUsage(user.id, 'define', result.usage, user.email).catch(err =>
        console.error('Failed to log usage:', err)
      );

      // Set lemma from dictionary
      result.definition.lemma = lemma;

      return NextResponse.json(result.definition);
    }

    // Aligned word: check cache first
    const lemma = await lemmatize(sourceText, sourceLang);

    const cached = await getCachedDefinition(lemma, alignedText, sourceLang);
    if (cached) {
      console.log(`Definition cache hit: "${sourceText}" → lemma "${lemma}"`);
      // Ensure dictionary lemma is on cached response
      cached.lemma = lemma;
      return NextResponse.json(cached);
    }

    // Cache miss → call LLM
    const result = await defineWord(apiKey, sourceText, alignedText, sourceLang, sentenceContext, sentenceTranslation);

    logUsage(user.id, 'define', result.usage, user.email).catch(err =>
      console.error('Failed to log usage:', err)
    );

    // Set lemma from dictionary (LLM no longer provides it)
    result.definition.lemma = lemma;

    // Cache if no note (note indicates unusual alignment, not universally cacheable)
    if (result.definition.note === null) {
      cacheDefinition(lemma, alignedText, sourceLang, result.definition).catch(err =>
        console.error('Failed to cache definition:', err)
      );
    }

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
