import { Redis } from '@upstash/redis';
import type { WordDefinition } from '@/types/definition';

const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL!,
  token: process.env.UPSTASH_REDIS_REST_TOKEN!,
});

function cacheKey(lemma: string, alignedText: string, lang: string): string {
  return `defcache:${lang.toLowerCase()}:${lemma.toLowerCase()}:${alignedText.toLowerCase()}`;
}

/**
 * Look up a cached word definition by lemma + aligned text.
 * Returns null on miss or error.
 */
export async function getCachedDefinition(
  lemma: string,
  alignedText: string,
  lang: string,
): Promise<WordDefinition | null> {
  try {
    return await redis.get<WordDefinition>(cacheKey(lemma, alignedText, lang));
  } catch {
    return null;
  }
}

/**
 * Store a word definition in the cache. Fire-and-forget safe.
 */
export async function cacheDefinition(
  lemma: string,
  alignedText: string,
  lang: string,
  definition: WordDefinition,
): Promise<void> {
  try {
    await redis.set(cacheKey(lemma, alignedText, lang), definition);
  } catch {
    // Silently fail — caching is best-effort
  }
}
