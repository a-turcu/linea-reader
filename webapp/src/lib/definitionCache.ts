type CacheEntry<T> = { value: T; expiresAt: number };

const cache = new Map<string, CacheEntry<unknown>>();
const TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 days

async function get<T>(key: string): Promise<T | undefined> {
  const entry = cache.get(key);
  if (!entry) return undefined;
  if (entry.expiresAt < Date.now()) {
    cache.delete(key);
    return undefined;
  }
  return entry.value as T;
}

async function set(key: string, value: unknown): Promise<void> {
  cache.set(key, { value, expiresAt: Date.now() + TTL_MS });
}

export const getCachedDefinition = (l: string, a: string | undefined, lang: string) =>
  get(l + '|' + (a ?? '') + '|' + lang);
export const cacheDefinition = (l: string, a: string | undefined, lang: string, def: unknown) =>
  set(l + '|' + (a ?? '') + '|' + lang, def);
export const getCachedExpressionDefinition = (t: string, lang: string) =>
  get('expr:' + t + '|' + lang);
export const cacheExpressionDefinition = (t: string, lang: string, def: unknown) =>
  set('expr:' + t + '|' + lang, def);
