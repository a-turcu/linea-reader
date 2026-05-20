import { NextRequest, NextResponse } from "next/server";
import type { GroupRequest, GroupResponse } from "@/types/group";

export const maxDuration = 30;

const SIDECAR_URL = process.env.HETZNER_SERVER_URL ?? "http://localhost:8001";

export async function POST(request: NextRequest) {
  let body: GroupRequest;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (!body.lang || !body.text) {
    return NextResponse.json(
      { error: "Missing required fields: lang, text" },
      { status: 400 },
    );
  }

  try {
    const headers: Record<string, string> = { "content-type": "application/json" };
    const apiKey = process.env.HETZNER_API_KEY;
    if (apiKey) headers["X-API-Key"] = apiKey;
    const upstream = await fetch(`${SIDECAR_URL}/group`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    if (!upstream.ok) {
      const text = await upstream.text();
      return NextResponse.json(
        { error: `Sidecar error ${upstream.status}: ${text}` },
        { status: 502 },
      );
    }
    const data = (await upstream.json()) as GroupResponse;
    return NextResponse.json(data);
  } catch (err) {
    // Sidecar unreachable — return a degraded response so the page still renders.
    const fallback: GroupResponse = {
      tokens: body.text.split(/(\s+)/).reduce<GroupResponse["tokens"]>((acc, chunk) => {
        const start = acc.length === 0 ? 0 : acc[acc.length - 1].end;
        acc.push({ text: chunk, start, end: start + chunk.length, groupId: null });
        return acc;
      }, []),
      groups: [],
    };
    console.warn("Group sidecar unreachable:", err instanceof Error ? err.message : err);
    return NextResponse.json(fallback);
  }
}
