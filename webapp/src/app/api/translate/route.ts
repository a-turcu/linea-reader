import { NextRequest, NextResponse } from 'next/server';
import { translateWithGroq } from '@/lib/translation/groqTranslate';
import { resolveGroqApiKey } from '@/lib/apiKeyServer';

export const maxDuration = 300;

export async function POST(request: NextRequest) {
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
    if (!apiKey) {
      return NextResponse.json(
        { error: 'GROQ_API_KEY not configured' },
        { status: 503 }
      );
    }

    const result = await translateWithGroq(text, source_lang, target_lang, apiKey);

    // Include usage in response if requested (for client-side cost tracking)
    if (body.include_usage && result.usage) {
      return NextResponse.json(result);
    }

    // Don't send usage to client by default
    const { usage, ...response } = result;
    void usage;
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