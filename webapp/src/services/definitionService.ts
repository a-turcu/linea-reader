import type { DefineRequest, Definition } from '@/types/definition';

export async function fetchDefinition(
  request: DefineRequest,
  signal?: AbortSignal,
): Promise<Definition> {
  const resp = await fetch('/api/define', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
    signal,
  });

  if (!resp.ok) {
    const body = await resp.text().catch(() => '');
    throw new Error(`Definition request failed (${resp.status}): ${body}`);
  }

  return resp.json();
}
