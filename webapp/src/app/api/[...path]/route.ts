/**
 * Catch-all API proxy route.
 * Forwards requests to the backend (RunPod in production, localhost in dev).
 * Injects Authorization header with RunPod API key (server-side only, never exposed to browser).
 *
 * Browser calls: /api/translate-paragraph → proxy → https://xyz.api.runpod.ai/translate-paragraph
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { translationRateLimit } from '@/lib/rateLimit';
import { checkQuota, incrementUsage } from '@/lib/quota';
import { hasActiveSubscription } from '@/lib/db/subscription-actions';

const RUNPOD_API_URL = process.env.RUNPOD_API_URL;
const RUNPOD_API_KEY = process.env.RUNPOD_API_KEY;

async function proxyRequest(request: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  // Auth check — reject unauthenticated requests
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // Rate limit by user ID
  const { success, remaining, reset } = await translationRateLimit.limit(user.id)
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
    )
  }

  const { path } = await params;
  const backendPath = '/' + path.join('/');

  // Translation quota check — only for translation endpoints
  if (backendPath === '/translate-paragraph') {
    const isPro = await hasActiveSubscription(user.id)
    const quota = await checkQuota(user.id, isPro)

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
      )
    }
  }

  if (!RUNPOD_API_URL) {
    return NextResponse.json(
      { error: 'RUNPOD_API_URL not configured' },
      { status: 503 }
    );
  }

  const targetUrl = `${RUNPOD_API_URL}${backendPath}`;

  const headers: Record<string, string> = {
    'Content-Type': request.headers.get('Content-Type') || 'application/json',
  };

  if (RUNPOD_API_KEY) {
    headers['Authorization'] = `Bearer ${RUNPOD_API_KEY}`;
  }

  try {
    const fetchOptions: RequestInit = {
      method: request.method,
      headers,
    };

    // Forward body for POST/PUT/PATCH
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      fetchOptions.body = await request.text();
    }

    const response = await fetch(targetUrl, fetchOptions);
    const responseBody = await response.text();

    // Increment quota counter on successful translation (fire-and-forget)
    if (backendPath === '/translate-paragraph' && response.status === 200) {
      incrementUsage(user.id).catch(err =>
        console.error('Failed to increment quota:', err)
      )
    }

    return new NextResponse(responseBody, {
      status: response.status,
      headers: {
        'Content-Type': response.headers.get('Content-Type') || 'application/json',
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return NextResponse.json(
      { error: `Proxy error: ${message}` },
      { status: 502 }
    );
  }
}

export const GET = proxyRequest;
export const POST = proxyRequest;
