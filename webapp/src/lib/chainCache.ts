import { Redis } from '@upstash/redis';
import type { ChainContent } from '@/types/chain';

const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL!,
  token: process.env.UPSTASH_REDIS_REST_TOKEN!,
});

// v4: drops FORMS field. v3: dropped SYNONYMS and EXAMPLE_2 (single EXAMPLE).
function cacheKey(lemma: string, lang: string): string {
  return `chaincache:v4:${lang.toLowerCase()}:${lemma.toLowerCase()}`;
}

export async function getCachedChain(
  lemma: string,
  lang: string,
): Promise<ChainContent | null> {
  try {
    return await redis.get<ChainContent>(cacheKey(lemma, lang));
  } catch {
    return null;
  }
}

export async function cacheChain(
  lemma: string,
  lang: string,
  chain: ChainContent,
): Promise<void> {
  try {
    await redis.set(cacheKey(lemma, lang), chain);
  } catch {
    // best-effort
  }
}
