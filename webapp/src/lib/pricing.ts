import type { GroqUsage } from '@/types/translation'

// Groq pricing per million tokens (USD)
// Source: usage-actions.ts server-side pricing (keep in sync)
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

export function formatCostUsd(cost: number): string {
  return `$${cost.toFixed(3)}`
}
