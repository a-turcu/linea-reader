import { Redis } from '@upstash/redis';

const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL!,
  token: process.env.UPSTASH_REDIS_REST_TOKEN!,
});

/**
 * Look up the lemma (dictionary form) of a word using Redis-stored
 * spaCy lookup dictionaries. Returns the original word (lowercased)
 * if not found or on error.
 */
export async function lemmatize(word: string, lang: string): Promise<string> {
  const key = word.toLowerCase();
  try {
    const lemma = await redis.hget<string>(`lemma:${lang}`, key);
    return lemma ?? key;
  } catch {
    return key;
  }
}
