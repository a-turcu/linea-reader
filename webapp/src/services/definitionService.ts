import { apiKeyHeaders } from '@/lib/apiKeyClient';
import type { DefineRequest, Definition } from '@/types/definition';

export async function fetchDefinition(
  request: DefineRequest,
  signal?: AbortSignal,
): Promise<Definition> {
  const resp = await fetch('/api/define', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...apiKeyHeaders() },
    body: JSON.stringify(request),
    signal,
  });

  if (!resp.ok) {
    const body = await resp.text().catch(() => '');
    throw new Error(`Definition request failed (${resp.status}): ${body}`);
  }

  return resp.json();
}

/**
 * Batch-lookup lemmas for a list of words from the server-side dictionary.
 * Returns a map of word (lowercase) → lemma (only entries where lemma differs from surface form).
 */
export async function batchLemmatize(
  words: string[],
  lang: string,
): Promise<Record<string, string>> {
  if (words.length === 0) return {};

  const resp = await fetch('/api/lemmatize', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ words, lang }),
  });

  if (!resp.ok) return {}; // Fail silently — lemma enrichment is best-effort

  const data = await resp.json();
  return data.lemmas ?? {};
}
