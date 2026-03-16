// scripts/clear-definition-cache.ts
//
// Usage: NODE_PATH=webapp/node_modules npx tsx scripts/clear-definition-cache.ts [lang]
//
// Clears all cached word definitions from Redis.
// Optional: pass a language code (nl, it, fr, de, es) to clear only that language.
// Without arguments, clears ALL cached definitions.

import { Redis } from '@upstash/redis';

const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL!,
  token: process.env.UPSTASH_REDIS_REST_TOKEN!,
});

async function main() {
  const lang = process.argv[2];
  const pattern = lang ? `defcache:${lang}:*` : 'defcache:*';

  console.log(`Scanning for keys matching "${pattern}"...`);

  let cursor = 0;
  let totalDeleted = 0;

  do {
    const [nextCursor, keys] = await redis.scan(cursor, { match: pattern, count: 100 });
    cursor = nextCursor;

    if (keys.length > 0) {
      const pipeline = redis.pipeline();
      for (const key of keys) {
        pipeline.del(key);
      }
      await pipeline.exec();
      totalDeleted += keys.length;
      console.log(`  deleted ${totalDeleted} keys...`);
    }
  } while (cursor !== 0);

  console.log(`Done. Deleted ${totalDeleted} cached definitions.`);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
