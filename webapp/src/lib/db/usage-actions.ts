import { db } from './drizzle'
import { usageLogs } from './schema'
import { sql } from 'drizzle-orm'
import { getPostHogServer } from '@/lib/posthog-server'
import type { GroqUsage } from '@/types/translation'

// Groq pricing per million tokens (USD)
// Update these when Groq changes pricing
const PRICING: Record<string, { input: number; output: number }> = {
  'llama-3.3-70b-versatile': { input: 0.59, output: 0.79 },
  'openai/gpt-oss-120b': { input: 0.15, output: 0.60 },
}

const DEFAULT_PRICING = { input: 1.0, output: 1.0 }

export function calculateCostUsd(usage: GroqUsage): number {
  const pricing = PRICING[usage.model] ?? DEFAULT_PRICING
  return (
    (usage.promptTokens * pricing.input) / 1_000_000 +
    (usage.completionTokens * pricing.output) / 1_000_000
  )
}

/** Log a single API call's usage. Fire-and-forget from API routes. */
export async function logUsage(
  userId: string,
  endpoint: string,
  usage: GroqUsage,
  email?: string,
): Promise<void> {
  const costUsd = calculateCostUsd(usage)

  // Store in PostgreSQL
  await db.insert(usageLogs).values({
    userId,
    endpoint,
    model: usage.model,
    promptTokens: usage.promptTokens,
    completionTokens: usage.completionTokens,
    totalTokens: usage.totalTokens,
    costUsd,
  })

  // Send to PostHog for dashboards
  const posthog = getPostHogServer()
  if (posthog) {
    posthog.capture({
      distinctId: userId,
      event: 'llm_usage',
      properties: {
        endpoint,
        model: usage.model,
        prompt_tokens: usage.promptTokens,
        completion_tokens: usage.completionTokens,
        total_tokens: usage.totalTokens,
        cost_usd: costUsd,
        ...(email && { $set: { email } }),
      },
    })
  }
}

/** Aggregate cost per user per month. */
export async function getCostsByUser() {
  const rows = await db.execute<{
    user_id: string
    month: string
    total_cost: number
    total_prompt_tokens: number
    total_completion_tokens: number
    request_count: number
  }>(sql`
    SELECT
      user_id,
      TO_CHAR(created_at, 'YYYY-MM') AS month,
      ROUND(SUM(cost_usd)::numeric, 6) AS total_cost,
      SUM(prompt_tokens) AS total_prompt_tokens,
      SUM(completion_tokens) AS total_completion_tokens,
      COUNT(*) AS request_count
    FROM usage_logs
    GROUP BY user_id, TO_CHAR(created_at, 'YYYY-MM')
    ORDER BY month DESC, total_cost DESC
  `)
  return rows
}

/** Aggregate cost per endpoint per month (for understanding cost breakdown). */
export async function getCostsByEndpoint() {
  const rows = await db.execute<{
    endpoint: string
    model: string
    month: string
    total_cost: number
    total_prompt_tokens: number
    total_completion_tokens: number
    request_count: number
  }>(sql`
    SELECT
      endpoint,
      model,
      TO_CHAR(created_at, 'YYYY-MM') AS month,
      ROUND(SUM(cost_usd)::numeric, 6) AS total_cost,
      SUM(prompt_tokens) AS total_prompt_tokens,
      SUM(completion_tokens) AS total_completion_tokens,
      COUNT(*) AS request_count
    FROM usage_logs
    GROUP BY endpoint, model, TO_CHAR(created_at, 'YYYY-MM')
    ORDER BY month DESC, total_cost DESC
  `)
  return rows
}

/** Get total cost across all users for the current month. */
export async function getCurrentMonthCost() {
  const [row] = await db.execute<{
    total_cost: number
    total_tokens: number
    request_count: number
  }>(sql`
    SELECT
      ROUND(SUM(cost_usd)::numeric, 6) AS total_cost,
      SUM(total_tokens) AS total_tokens,
      COUNT(*) AS request_count
    FROM usage_logs
    WHERE TO_CHAR(created_at, 'YYYY-MM') = TO_CHAR(NOW(), 'YYYY-MM')
  `)
  return row ?? { total_cost: 0, total_tokens: 0, request_count: 0 }
}
