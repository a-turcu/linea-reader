# Capacity Planning Report

**Date**: 2026-02-06
**Platform**: RunPod Serverless (CPU3 4vCPU/8GB)
**Endpoint**: `/translate-paragraph` (full translation + alignment pipeline)
**Target**: 100-user pilot

## Infrastructure

| Component | Detail |
|-----------|--------|
| Container image | `python:3.11-slim` + CPU-only PyTorch |
| LLM | Groq Llama 3.3-70B (external API) |
| Alignment model | SimAlign (LaBSE) running locally on CPU |
| NLP | spaCy (nl, en, it models) |
| Web server | Uvicorn, 1 worker per container |
| RunPod tier | CPU3: 4 vCPU, 8 GB RAM |
| Billing | Per-second (idle and active charged at the same rate) |
| Flex rate | $0.000040/s ($0.144/hr) |
| Active worker rate | ~$0.000028/s (up to 30% discount, $0.101/hr) |

## Load Test Results

### Test 1: 10 concurrent requests

**Config**: 1 active worker, 8s idle timeout, 600s execution timeout.

| Metric | Value |
|--------|-------|
| Success rate | 100% (10/10) |
| Wall-clock (total) | 17.09s |
| Throughput | 0.6 req/s |
| Min / Median / P95 / Max | 4.49s / 10.79s / 16.46s / 17.03s |
| Avg server compute | 1.65s |
| Avg LLM time | 1.05s |
| Avg alignment time | 0.49s |

### Test 2: 60 concurrent requests

**Config**: 1 active worker, 8s idle timeout, 600s execution timeout.

| Metric | Value |
|--------|-------|
| Success rate | 98.3% (59/60, 1x 502) |
| Wall-clock (total) | 58.51s |
| Throughput | 1.0 req/s |
| Min / Median / P95 / Max | 2.66s / 38.02s / 55.93s / 58.43s |
| Avg server compute | 1.26s |
| Avg LLM time | 1.06s |
| Avg alignment time | 0.14s |

**Key finding**: Server compute stays fast (~1.3s) even at 60 concurrent, but wall-clock explodes to median 38s because 59 requests are queuing for cold-start flex workers. The 8s idle timeout means no flex workers survive between bursts. The 502 error is a Cloudflare gateway timeout from RunPod's load balancer — a worker took too long to become available.

## Analysis

### Server Compute Breakdown

| Phase | Avg Time | % of Compute |
|-------|----------|-------------|
| Groq LLM API | ~1.05s | ~75% |
| SimAlign (CPU) | ~0.15s (warm) | ~11% |
| Overhead (spaCy, parsing) | ~0.10s | ~7% |
| Cold-start penalty (first req) | +1-2s | alignment model loading |

Compute per request is consistently **~1.3s warm**. The bottleneck under concurrency is entirely RunPod worker availability, not server performance.

### Cost Per Request

| Metric | Value |
|--------|-------|
| Compute cost per request | ~$0.00008 |
| Per 1,000 requests | $0.08 |
| Per 10,000 requests | $0.80 |

This is RunPod compute cost only. Groq API costs are separate (currently free tier / very low cost for Llama models).

### User Workflow Model

| Phase | Duration | Requests | Pattern |
|-------|----------|----------|---------|
| Translate | ~5-10s | 5 pages (concurrent burst) | 5 requests fired quickly |
| Read | 15-20 min | 0 | Idle gap |
| Repeat | — | — | ~3-4 cycles/hour |

Each user generates **~15-20 requests/hour** in bursts of 5.

## 100-User Pilot: Load Profile

| Metric | Value |
|--------|-------|
| Users | 100 |
| Requests per user per hour | ~15-20 |
| Total requests/hour (if all active) | 1,500-2,000 |
| Average request rate | ~0.5 req/s |
| Peak burst (10 users turning pages simultaneously) | 50 concurrent requests |
| Requests per day (4hr active window) | ~6,000-8,000 |
| Requests per month | ~180,000-240,000 |

Not all 100 users will be active at the same time. With staggered reading sessions across a 4-hour window, typical concurrency is 5-15 requests, with occasional peaks of 30-50.

## Current Configuration

| Setting | Value |
|---------|-------|
| **Active workers** | **0** |
| **Idle timeout** | **8s** |
| **Execution timeout** | **180s** |
| **Max workers** | **15** |

### Rationale

Each reading cycle (translate 5 pages, then read for 15-20 min) cold-starts fresh workers. With an 8s idle timeout, workers shut down almost immediately after the burst completes, so we only pay for actual compute time plus ~8s of idle per worker per burst.

This accepts a cold-start penalty (~4-5s on the first request of each burst) in exchange for near-zero idle costs. The tradeoff is appropriate because:

- Cold starts only add latency, not extra compute cost
- Users are about to read for 15-20 min anyway — a few extra seconds at page-turn time is acceptable
- The 8s timeout keeps workers alive just long enough to handle all 5 pages in a burst without each one cold-starting separately

### Scaling options (if needed later)

| Change | Effect | Added cost |
|--------|--------|-----------|
| +1 active worker | Eliminates cold start for first request of each burst | +$72.58/month |
| Idle timeout → 1500s | Flex workers survive reading gaps, eliminating cold starts between cycles | +~$120-170/month (idle time) |
| Both combined | Redundant — pick one or the other | — |

Active workers and long idle timeouts solve the same problem (keeping workers warm). With 100 staggered users, a longer idle timeout alone may be sufficient since user A's burst keeps workers alive for user B's burst minutes later.

## Monthly Cost Estimate (100-user pilot)

| Component | Calculation | Monthly cost |
|-----------|------------|-------------:|
| Active workers | 0 | $0.00 |
| Flex compute | ~200,000 req × 1.3s × $0.000040/s | ~$10.40 |
| Flex idle (8s per worker per burst) | ~200,000 req/5 × 8s × $0.000040/s | ~$1.28 |
| **Total** | | **~$12/month** |

**Cost per user**: ~$0.12/month.

**Zero usage = zero cost.** With 0 active workers, no workers run when there are no requests. If nobody uses the app, you pay nothing.

## Reproducing These Results

```bash
cd server

# 10 concurrent (baseline)
uv run python loadtest.py \
  --endpoint https://<endpoint>.api.runpod.ai \
  --api-key <key> \
  --concurrency 10

# 60 concurrent (stress test)
uv run python loadtest.py \
  --endpoint https://<endpoint>.api.runpod.ai \
  --api-key <key> \
  --concurrency 60
```

Raw test outputs:
- [`loadtest_20260206_150134.txt`](../loadtest_20260206_150134.txt) (10 concurrent)
- [`loadtest_20260206_154401.txt`](../loadtest_20260206_154401.txt) (60 concurrent)
