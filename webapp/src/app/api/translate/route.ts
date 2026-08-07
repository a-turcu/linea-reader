import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { translationRateLimit } from '@/lib/rateLimit';
import { checkQuota, incrementUsage } from '@/lib/quota';
import { hasActiveSubscription } from '@/lib/db/subscription-actions';
import { translateWithGroq } from '@/lib/translation/groqTranslate';
import { logUsage } from '@/lib/db/usage-actions';
import { resolveGroqApiKey } from '@/lib/apiKeyServer';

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

  // Quota check (skip gracefully if Redis is unavailable)
  let isPro = false;
  try {
    isPro = await hasActiveSubscription(user.id);
  } catch {
    // proceed without subscription check
  }
  let quota: { allowed: boolean; used: number; limit: number; remaining: number };
  try {
    quota = await checkQuota(user.id, isPro);
  } catch (err) {
    console.error('Quota check failed, proceeding without:', err);
    quota = { allowed: true, used: 0, limit: Infinity, remaining: Infinity };
  }
  if (!quota.allowed) {
    return NextResponse.json(
      {
        error: 'Monthly translation limit reached',
        quota: { used: quota.used, limit: quota.limit },
      },
      {
        status: 403,
        headers: {
          'X-Quota-Used': quota.used.toString(),
          'X-Quota-Limit': quota.limit.toString(),
        },
      }
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON in request body' },
      { status: 400 }
    );
  }

  try {
    const { text, source_lang, target_lang, book_title, page_number } = body;

    if (!text || !source_lang || !target_lang) {
      return NextResponse.json(
        { error: 'Missing required fields: text, source_lang, target_lang' },
        { status: 400 }
      );
    }

    const SUPPORTED_LANGS = ['nl', 'it', 'de', 'fr', 'es'];
    if (!SUPPORTED_LANGS.includes(source_lang)) {
      return NextResponse.json(
        { error: `Unsupported source language: ${source_lang}` },
        { status: 400 }
      );
    }

    if (text.length > 50000) {
      return NextResponse.json(
        { error: 'Text too long (max 50,000 characters)' },
        { status: 400 }
      );
    }

    const logContext = book_title ? ` [${book_title} p${page_number}]` : '';
    console.log(`Translating ${source_lang}→${target_lang}${logContext} (${text.length} chars)`);

    const apiKey = resolveGroqApiKey(request);

    const result = await translateWithGroq(text, source_lang, target_lang, apiKey);

    // Increment quota (fire-and-forget)
    incrementUsage(user.id).catch(err =>
      console.error('Failed to increment quota:', err)
    );

    // Log usage (fire-and-forget)
    if (result.usage) {
      logUsage(user.id, 'translate', result.usage, user.email).catch(err =>
        console.error('Failed to log usage:', err)
      );
    }

    // Include usage in response if requested (for client-side cost tracking)
    if (body.include_usage && result.usage) {
      return NextResponse.json(result);
    }

    // Don't send usage to client by default
    const { usage: _usage, ...response } = result;
    return NextResponse.json(response);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('Translation error:', message);
    return NextResponse.json(
      { error: `Translation failed: ${message}` },
      { status: 502 }
    );
  }
}
