# Rate Limit Pacing Strategy

## Problem

The full pipeline (alignment + idiom detection + verification) uses ~37-67K tokens per page on gpt-oss-120b (250K TPM limit). Batch-translating 4+ pages hits TPM within a minute.

## Implemented: Client-Side Pacing

Restructure `handleTranslateRange` into two passes:

1. **Pass 1**: Translate all pages fast (1 API call each, ~2s per page). User sees text immediately.
2. **Pass 2**: Align page 1 at full speed (all concurrent). Then align remaining pages one at a time with ~9s delay between pages to stay under 250K TPM.

## Future: Server-Side Token Budget (Redis)

When multiple concurrent users become a concern, add global coordination via Upstash Redis:

1. After each Groq call, log tokens to Redis: `ZADD groq:tpm <timestamp> <tokens_used>`
2. Before starting a page's alignment, query rolling 60s window: `ZRANGEBYSCORE groq:tpm <now-60s> +inf` and sum
3. If remaining budget < estimated page cost (~40K tokens), calculate delay: `(deficit / 250K) * 60s` and wait
4. Trim expired entries periodically: `ZREMRANGEBYSCORE groq:tpm -inf <now-60s>`

This coordinates across all users/requests sharing the same Groq API key. Uses existing Upstash Redis infrastructure.
