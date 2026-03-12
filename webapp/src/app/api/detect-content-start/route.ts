import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { detectContentStartWithGroq } from '@/lib/translation/detectContentStart';
import { logUsage } from '@/lib/db/usage-actions';

export const maxDuration = 30;

export async function POST(request: NextRequest) {
  // Auth check
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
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
    const { paragraphs, toc_labels } = body;

    if (!Array.isArray(paragraphs)) {
      return NextResponse.json(
        { error: 'Missing required field: paragraphs' },
        { status: 400 }
      );
    }

    const result = await detectContentStartWithGroq({
      paragraphs,
      toc_labels: toc_labels ?? [],
    });

    console.log(`Content start detected: index=${result.content_start_index}, label='${result.label}'`);

    // Log usage if LLM was called (not deterministic match)
    if (result.usage) {
      logUsage(user.id, 'detect-content-start', result.usage, user.email).catch(err =>
        console.error('Failed to log usage:', err)
      );
    }

    // Don't send usage to client
    const { usage: _usage, ...response } = result;
    return NextResponse.json(response);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('Content start detection error:', message);

    // Non-fatal: return default (start from beginning)
    return NextResponse.json({ content_start_index: 0, label: '' });
  }
}
