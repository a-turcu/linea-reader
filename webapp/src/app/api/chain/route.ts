import { NextRequest, NextResponse } from 'next/server';
import { generateChain, DEFAULT_CHAIN_MODEL } from '@/lib/translation/generateChain';
import { calculateCostUsd } from '@/lib/pricing';
import { resolveGroqApiKey } from '@/lib/apiKeyServer';
import type { ChainRequest, ChainResponse } from '@/types/chain';

export const maxDuration = 60;
// validator+retry v3 whole-word

export async function POST(request: NextRequest) {
  let body: ChainRequest;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const { word, sentence, sourceLang, surface, construction, model } = body;
  if (!word || !sentence || !sourceLang) {
    return NextResponse.json(
      { error: 'Missing required fields: word, sentence, sourceLang' },
      { status: 400 },
    );
  }

  const apiKey = resolveGroqApiKey(request);
  if (!apiKey) {
    return NextResponse.json({ error: 'GROQ_API_KEY not configured' }, { status: 503 });
  }

  const chosenModel = model || DEFAULT_CHAIN_MODEL;

  try {
    const startedAt = Date.now();
    const { chain, usage, violations, retried } = await generateChain(
      apiKey,
      word,
      sentence,
      sourceLang,
      surface,
      construction,
      chosenModel,
    );
    const latencyMs = Date.now() - startedAt;
    const costUsd = calculateCostUsd(usage);

    const response: ChainResponse = { ...chain, usage, costUsd, latencyMs, violations, retried };
    return NextResponse.json(response);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('Chain generation error:', message);
    return NextResponse.json({ error: `Chain failed: ${message}` }, { status: 502 });
  }
}
