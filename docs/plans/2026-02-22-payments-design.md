# Payments Design — Lemon Squeezy

**Date:** 2026-02-22
**Status:** Approved

## Tiers

- **Free**: 50 pages/month translation quota
- **Pro (€5/month)**: Unlimited translations (not exposed to users yet — pending legal structure)

## Cost Analysis

| Component | Cost per page |
|-----------|--------------|
| Groq API (Llama 3.3 70B) | ~$0.00063 |
| RunPod CPU serverless ($0.00004/s, ~5s/page) | ~$0.00022 |
| **Total variable** | **~$0.00085** |

At €5/month Pro: ~5,400 pages/user/month (effectively unlimited).
Free tier (50 pages): costs ~$0.04/user/month.

Fixed costs: ~$26/month (Supabase Pro $25 + domain $1). Break-even at ~6 paying users.

## Architecture

### Translation Quota (Active — Beta)

- **Redis counter** per user per month: key `quota:{userId}:{YYYY-MM}`
- Incremented in API proxy on successful `translate-paragraph` response
- TTL: 45 days (auto-cleanup after month ends)
- Checked before forwarding to RunPod: if >= 50 and no active subscription → return 403
- Reuses existing Upstash Redis instance (same as rate limiting)

### Quota UI (Active — Beta)

- Quota indicator in library header: "12/50 pages translated this month"
- When limit reached: message in translation prompt area explaining the limit
- Server action `getTranslationQuota()` returns { used, limit }
- No upgrade button yet — just informational

### Lemon Squeezy Backend (Implemented but not called)

**DB Schema** — `subscriptions` table:
- id, userId (unique), lemonSqueezyCustomerId, lemonSqueezySubscriptionId (unique)
- status ('active', 'cancelled', 'expired', 'past_due', 'paused')
- currentPeriodEnd, createdAt, updatedAt

**Webhook** — `POST /api/webhooks/lemon-squeezy`:
- HMAC signature verification
- Handles: subscription_created, subscription_updated
- Upserts into subscriptions table

**Checkout** — Server action `getCheckoutUrl()`:
- Uses @lemonsqueezy/lemonsqueezy.js SDK
- Passes user.id as custom data
- Not called from any UI

### Env Vars

```
LEMONSQUEEZY_API_KEY=           # Not needed yet for beta
LEMONSQUEEZY_STORE_ID=          # Not needed yet for beta
LEMONSQUEEZY_WEBHOOK_SECRET=    # Not needed yet for beta
LEMONSQUEEZY_VARIANT_ID=        # Not needed yet for beta
```

## What's Deferred

- Pricing/upgrade page
- Upgrade button in quota limit message
- Lemon Squeezy account setup
- Customer portal link in settings
