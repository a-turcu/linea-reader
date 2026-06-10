import { NextRequest, NextResponse } from "next/server";
import type { GroupResponse, GroupBatchResponse } from "@/types/group";

export const maxDuration = 30;

const SIDECAR_URL = process.env.HETZNER_SERVER_URL ?? "http://localhost:8001";

async function fetchBatchFromSidecar(lang: string, texts: string[]): Promise<(GroupResponse | null)[]> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  const apiKey = process.env.HETZNER_API_KEY;
  if (apiKey) headers["X-API-Key"] = apiKey;

  const upstream = await fetch(`${SIDECAR_URL}/group/batch`, {
    method: "POST",
    headers,
    body: JSON.stringify({ lang, texts }),
    signal: AbortSignal.timeout(15_000),
  });

  if (!upstream.ok) {
    throw new Error(`Sidecar batch error ${upstream.status}: ${await upstream.text()}`);
  }

  const data = (await upstream.json()) as GroupBatchResponse;
  return data.results;
}

async function fetchIndividual(
  lang: string,
  text: string,
  signal?: AbortSignal,
): Promise<GroupResponse> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  const apiKey = process.env.HETZNER_API_KEY;
  if (apiKey) headers["X-API-Key"] = apiKey;

  const upstream = await fetch(`${SIDECAR_URL}/group`, {
    method: "POST",
    headers,
    body: JSON.stringify({ lang, text }),
    signal: signal ?? AbortSignal.timeout(15_000),
  });

  if (!upstream.ok) {
    throw new Error(`Sidecar error ${upstream.status}: ${await upstream.text()}`);
  }

  return upstream.json() as Promise<GroupResponse>;
}

export async function POST(request: NextRequest) {
  let body: { lang: string; texts: string[] };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (!body.lang || !body.texts || !Array.isArray(body.texts) || body.texts.length === 0) {
    return NextResponse.json(
      { error: "Missing required fields: lang, texts (non-empty array)" },
      { status: 400 },
    );
  }

  const { lang, texts } = body;
  const results: (GroupResponse | null)[] = new Array(texts.length).fill(null);

  // Try batch endpoint
  try {
    const batchResults = await fetchBatchFromSidecar(lang, texts);

    for (let j = 0; j < texts.length; j++) {
      if (batchResults[j]) results[j] = batchResults[j]!;
    }
  } catch {
    // Fall back to individual requests with concurrency limit
    const CONCURRENCY = 6;
    let cursor = 0;

    async function processBatch(): Promise<void> {
      const chunk = texts.slice(cursor, cursor + CONCURRENCY);
      cursor += CONCURRENCY;
      if (chunk.length === 0) return;

      await Promise.allSettled(
        chunk.map(async (text, i) => {
          const originalIdx = cursor - CONCURRENCY + i;
          try {
            results[originalIdx] = await fetchIndividual(lang, text);
          } catch {
            // leave as null — client degrades gracefully
          }
        }),
      );

      return processBatch();
    }

    await processBatch();
  }

  return NextResponse.json({ results });
}
