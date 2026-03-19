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

// Retry config for RunPod cold starts ("no workers available" / 502s)
const MAX_RETRIES = 3;
const RETRY_DELAYS_MS = [5_000, 8_000, 12_000]; // escalating backoff

/**
 * Check if a RunPod response is a retryable cold-start error.
 * RunPod returns 502 with "no workers available" during cold starts,
 * or the fetch itself may fail with a network error.
 */
function isRetryableResponse(status: number, body: string): boolean {
  if (status === 502 || status === 503) return true;
  if (body.includes('no workers available')) return true;
  return false;
}

async function proxyRequest(request: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  // Auth check — reject unauthenticated requests
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // Rate limit by user ID (skip gracefully if Redis is unavailable)
  try {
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
  } catch (err) {
    console.error('Rate limit check failed, proceeding without:', err);
  }

  const { path } = await params;
  const backendPath = '/' + path.join('/');

  // Translation quota check — only for translation endpoints
  if (backendPath === '/translate-paragraph') {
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

  const fetchOptions: RequestInit = {
    method: request.method,
    headers,
  };

  // Read body once (can't re-read from request on retries)
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    fetchOptions.body = await request.text();
  }

  let lastStatus = 502;
  let lastBody = '';

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      const response = await fetch(targetUrl, fetchOptions);
      const responseBody = await response.text();

      if (!response.ok) {
        console.warn(`[proxy] ${backendPath} got ${response.status}: ${responseBody.slice(0, 500)}`);
      }

      if (isRetryableResponse(response.status, responseBody) && attempt < MAX_RETRIES) {
        lastStatus = response.status;
        lastBody = responseBody;
        console.warn(`[proxy] ${backendPath} attempt ${attempt + 1}/${MAX_RETRIES + 1}, retrying in ${RETRY_DELAYS_MS[attempt]}ms...`);
        await new Promise(r => setTimeout(r, RETRY_DELAYS_MS[attempt]));
        continue;
      }

      // Increment quota counter on successful translation (fire-and-forget)
      if (backendPath === '/translate-paragraph' && response.status === 200) {
        incrementUsage(user.id).catch(err =>
          console.error('Failed to increment quota:', err)
        )
      }

      if (attempt > 0 && response.status === 200) {
        console.log(`[proxy] ${backendPath} succeeded on attempt ${attempt + 1}`);
      }

      return new NextResponse(responseBody, {
        status: response.status,
        headers: {
          'Content-Type': response.headers.get('Content-Type') || 'application/json',
        },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      lastStatus = 502;
      lastBody = JSON.stringify({ error: `Proxy error: ${message}` });

      if (attempt < MAX_RETRIES) {
        console.warn(`[proxy] ${backendPath} attempt ${attempt + 1} failed (${message}), retrying in ${RETRY_DELAYS_MS[attempt]}ms...`);
        await new Promise(r => setTimeout(r, RETRY_DELAYS_MS[attempt]));
        continue;
      }
    }
  }

  // All retries exhausted
  console.error(`[proxy] ${backendPath} failed after ${MAX_RETRIES + 1} attempts (last status: ${lastStatus})`);
  return new NextResponse(lastBody, {
    status: lastStatus,
    headers: { 'Content-Type': 'application/json' },
  });
}

export const GET = proxyRequest;
export const POST = proxyRequest;
