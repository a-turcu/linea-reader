/**
 * Feature flags.
 *
 * Idiom detection is disabled for the Open Beta (2026-04-07). Reasons:
 * - Cost: the two-pass LLM idiom pipeline accounts for ~68% of translation
 *   pipeline cost. With all beta users on the free 50-page quota and no
 *   upgrade UI, the spend is not justified.
 * - Latency: it adds a separate phase 2 enrichment round-trip per page.
 *
 * The idiom detection code paths are preserved and gated behind this flag
 * so they can be re-enabled once tier economics are in place.
 */
export const IDIOM_DETECTION_ENABLED = false;
