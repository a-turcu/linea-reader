# Expression Detection v6 Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Improve idiom detection F1 (>65%) with precision bias (>70%) via better few-shot prompting and optional translation context.

**Architecture:** Two new prompt versions (v6, v6t) added to the existing experiment framework. v6 adds negative few-shot examples and boundary guidance. v6t extends v6 with English translation context. Evaluation gains relaxed matching for boundary mismatches.

**Tech Stack:** TypeScript, Groq API (gpt-oss-120b), existing experiment framework in `experiments/expression-detection/`.

**Spec:** `docs/superpowers/specs/2026-03-16-expression-detection-v6-design.md`

---

## File Structure

| File | Action | Responsibility |
|------|--------|----------------|
| `experiments/expression-detection/types.ts` | Modify | Add relaxed metric fields to `EvalMetrics` |
| `experiments/expression-detection/prompt.ts` | Modify | Add v6/v6t prompt versions, translation parameter |
| `experiments/expression-detection/detect-expressions.ts` | Modify | Pass translation through to prompt builder |
| `experiments/expression-detection/evaluate.ts` | Modify | Relaxed matching, translation loading, report format |
| `experiments/expression-detection/detect-expressions.test.ts` | Modify | Tests for new prompt versions |

---

## Chunk 1: Relaxed Matching in Evaluation

### Task 1: Extend EvalMetrics type

**Files:**
- Modify: `experiments/expression-detection/types.ts:34-43`

- [ ] **Step 1: Add relaxed fields to EvalMetrics**

```typescript
/** Evaluation metrics */
export interface EvalMetrics {
  precision: number;
  recall: number;
  exactMatches: number;
  totalPredicted: number;
  totalGold: number;
  partialOverDetections: number;
  partialUnderDetections: number;
  relaxedMatches: number;
  relaxedPrecision: number;
  relaxedRecall: number;
  relaxedF1: number;
}
```

- [ ] **Step 2: Commit**

```bash
git add experiments/expression-detection/types.ts
git commit -m "add relaxed metric fields to EvalMetrics"
```

### Task 2: Implement relaxed matching in computeMetrics

**Files:**
- Modify: `experiments/expression-detection/evaluate.ts:34-67`

- [ ] **Step 1: Update computeMetrics to compute relaxed matches**

After the existing exact-match loop, add relaxed matching. A relaxed match is: predicted indices are a superset of gold indices, with at most 2 extra tokens, AND the prediction was not already an exact match.

```typescript
function computeMetrics(predictions: PredictionEntry[]): EvalMetrics {
  let exactMatches = 0;
  let totalPredicted = 0;
  let totalGold = 0;
  let partialOverDetections = 0;
  let partialUnderDetections = 0;

  for (const entry of predictions) {
    totalPredicted += entry.predicted.length;
    totalGold += entry.gold.length;

    for (const pred of entry.predicted) {
      const exactMatch = entry.gold.some(g => setsEqual(pred.indices, g.indices));
      if (exactMatch) {
        exactMatches++;
      } else {
        const overMatch = entry.gold.some(g => isSuperset(pred.indices, g.indices) && pred.indices.length > g.indices.length);
        const underMatch = entry.gold.some(g => isSuperset(g.indices, pred.indices) && pred.indices.length < g.indices.length);
        if (overMatch) partialOverDetections++;
        if (underMatch) partialUnderDetections++;
      }
    }
  }

  // Relaxed matching: count predictions that are supersets of gold with at most 2 extra tokens
  let relaxedMatches = exactMatches;
  for (const entry of predictions) {
    for (const pred of entry.predicted) {
      // Skip if already an exact match
      if (entry.gold.some(g => setsEqual(pred.indices, g.indices))) continue;
      // Check if it's a close superset of any gold expression
      const closeOverMatch = entry.gold.some(g =>
        isSuperset(pred.indices, g.indices) &&
        pred.indices.length > g.indices.length &&
        pred.indices.length - g.indices.length <= 2
      );
      if (closeOverMatch) relaxedMatches++;
    }
  }

  const relaxedPrecision = totalPredicted > 0 ? relaxedMatches / totalPredicted : 0;
  const relaxedRecall = totalGold > 0 ? relaxedMatches / totalGold : 0;
  const relaxedF1 = relaxedPrecision + relaxedRecall > 0
    ? 2 * relaxedPrecision * relaxedRecall / (relaxedPrecision + relaxedRecall) : 0;

  return {
    precision: totalPredicted > 0 ? exactMatches / totalPredicted : 0,
    recall: totalGold > 0 ? exactMatches / totalGold : 0,
    exactMatches,
    totalPredicted,
    totalGold,
    partialOverDetections,
    partialUnderDetections,
    relaxedMatches,
    relaxedPrecision,
    relaxedRecall,
    relaxedF1,
  };
}
```

- [ ] **Step 2: Update formatReport to include relaxed metrics**

In `formatReport` (line 199), add relaxed metrics after the existing overall metrics section:

```typescript
// After the existing precision/recall lines:
const f1 = overall.precision + overall.recall > 0
  ? 2 * overall.precision * overall.recall / (overall.precision + overall.recall) : 0;
lines.push(`- F1: ${(f1 * 100).toFixed(1)}%`);
lines.push(`- Relaxed Precision: ${(overall.relaxedPrecision * 100).toFixed(1)}% (${overall.relaxedMatches}/${overall.totalPredicted})`);
lines.push(`- Relaxed Recall: ${(overall.relaxedRecall * 100).toFixed(1)}% (${overall.relaxedMatches}/${overall.totalGold})`);
lines.push(`- Relaxed F1: ${(overall.relaxedF1 * 100).toFixed(1)}%`);
```

Also add relaxed metrics to the per-language section. In the per-language loop (around line 218), after the existing precision/recall/sentences lines, add:

```typescript
const langF1 = langMetrics.precision + langMetrics.recall > 0
  ? 2 * langMetrics.precision * langMetrics.recall / (langMetrics.precision + langMetrics.recall) : 0;
lines.push(`- F1: ${(langF1 * 100).toFixed(1)}%`);
lines.push(`- Relaxed Precision: ${(langMetrics.relaxedPrecision * 100).toFixed(1)}%`);
lines.push(`- Relaxed Recall: ${(langMetrics.relaxedRecall * 100).toFixed(1)}%`);
lines.push(`- Relaxed F1: ${(langMetrics.relaxedF1 * 100).toFixed(1)}%`);
```

- [ ] **Step 3: Verify by re-evaluating existing v5 predictions**

Run: `node -e "..." ` — load `results/predictions-single-v5-rmedium-gpt-oss-120b.json`, pass through updated `computeMetrics`, print strict vs relaxed. Expected: relaxed matches > exact matches (the 7 over-detections from the v5-medium run should partially convert).

- [ ] **Step 4: Commit**

```bash
git add experiments/expression-detection/evaluate.ts
git commit -m "add relaxed matching to evaluation metrics"
```

---

## Chunk 2: v6 and v6t Prompts

### Task 3: Add v6 prompt with negative examples and boundary guidance

**Files:**
- Modify: `experiments/expression-detection/prompt.ts:80` (PromptVersion type)
- Modify: `experiments/expression-detection/prompt.ts:82-97` (buildSinglePrompt)

- [ ] **Step 1: Extend PromptVersion type**

```typescript
export type PromptVersion = 'v1' | 'v2' | 'v3' | 'v4' | 'v5' | 'v6' | 'v6t';
```

- [ ] **Step 2: Add v6 system prompt and examples**

Add new constants above `buildSinglePrompt`. The v6 prompt is the v5 base (`SYSTEM_PROMPT` + `SINGLE_EXAMPLE`) plus boundary guidance and negative examples. **All example sentences must be invented, not from the gold set.**

```typescript
const BOUNDARY_GUIDANCE = `\nInclude only the core idiom tokens. Do not include subject pronouns (il, ça, je), articles, or surrounding words that are not part of the fixed expression itself.`;

const NEGATIVE_EXAMPLES = `

Example — not an idiom:
Source (nl): 0:Hij 1:trok 2:zijn 3:jas 4:aan 5:en 6:ging 7:naar 8:buiten

NONE (zijn jas aantrekken = regular verb + object, compositional meaning)

Example — not an idiom:
Source (fr): 0:Elle 1:a 2:acheté 3:la 4:grande 5:maison 6:près 7:du 8:lac

NONE (la grande maison = adjective + noun, literal meaning)

Example — not an idiom:
Source (nl): 0:Er 1:was 2:veel 3:te 4:vertellen 5:over 6:de 7:reis

NONE (veel te vertellen = regular infinitive construction, compositional)

Example — not an idiom:
Source (it): 0:Maria 1:ha 2:aperto 3:la 4:porta 5:e 6:è 7:entrata

NONE (aperto la porta = opened the door, literal meaning)

Example — correct boundary (do not include subject pronoun):
Source (fr): 0:Il 1:pensait 2:que 3:ça 4:ne 5:valait 6:pas 7:la 8:peine 9:de 10:continuer

[4,5,6,7,8] ne valait pas la peine (idiom: not worth it)`;

const SYSTEM_PROMPT_V6 = SYSTEM_PROMPT + BOUNDARY_GUIDANCE + SINGLE_EXAMPLE + NEGATIVE_EXAMPLES;
```

- [ ] **Step 3: Add v6t system prompt**

```typescript
const TRANSLATION_CONTEXT_INSTRUCTION = `\nA translation is provided for context to help you understand the sentence. Detect idioms in the SOURCE sentence only. Do not detect idioms in the translation.`;

const SYSTEM_PROMPT_V6T = SYSTEM_PROMPT + TRANSLATION_CONTEXT_INSTRUCTION + BOUNDARY_GUIDANCE + SINGLE_EXAMPLE + NEGATIVE_EXAMPLES;
```

- [ ] **Step 4: Update buildSinglePrompt with v6/v6t branches and translation parameter**

```typescript
export function buildSinglePrompt(
  tokens: string[],
  lang: string,
  version: PromptVersion = 'v5',
  translation?: string,
): {
  system: string;
  user: string;
} {
  const indexed = tokens.map((t, i) => `${i}:${t}`).join(' ');
  if (version === 'v1') {
    return {
      system: SYSTEM_PROMPT_V1 + SINGLE_EXAMPLE_V1,
      user: `Identify multi-word expressions in this sentence.\nSource (${lang}): ${indexed}`,
    };
  }
  if (version === 'v6t') {
    let userMsg = `Identify idioms in this sentence.\nSource (${lang}): ${indexed}`;
    if (translation) {
      userMsg += `\nTranslation (en): ${translation}`;
    }
    return {
      system: SYSTEM_PROMPT_V6T,
      user: userMsg,
    };
  }
  if (version === 'v6') {
    return {
      system: SYSTEM_PROMPT_V6,
      user: `Identify idioms in this sentence.\nSource (${lang}): ${indexed}`,
    };
  }
  // v2-v5 all use the same prompt
  return {
    system: SYSTEM_PROMPT + SINGLE_EXAMPLE,
    user: `Identify idioms in this sentence.\nSource (${lang}): ${indexed}`,
  };
}
```

- [ ] **Step 5: Commit**

```bash
git add experiments/expression-detection/prompt.ts
git commit -m "add v6 and v6t prompt versions with negative examples and boundary guidance"
```

### Task 4: Pass translation through detect-expressions

**Files:**
- Modify: `experiments/expression-detection/detect-expressions.ts:54-65`

- [ ] **Step 1: Add translation parameter to detectSingle**

```typescript
export async function detectSingle(
  tokens: string[],
  lang: string,
  model: ModelKey = 'gpt-oss-120b',
  promptVersion: PromptVersion = 'v5',
  reasoning: ReasoningEffort = 'none',
  translation?: string,
): Promise<{ expressions: ExpressionGroup[]; raw: string }> {
  const { system, user } = buildSinglePrompt(tokens, lang, promptVersion, translation);
  const resp = await callLLM(system, user, model, reasoning);
  const expressions = parseDetectionOutput(resp.content);
  return { expressions, raw: resp.content };
}
```

- [ ] **Step 2: Commit**

```bash
git add experiments/expression-detection/detect-expressions.ts
git commit -m "add translation parameter to detectSingle"
```

---

## Chunk 3: Evaluation Harness Updates

### Task 5: Support v6t translation loading in evaluate.ts

**Files:**
- Modify: `experiments/expression-detection/evaluate.ts:69-127` (runSingle)
- Modify: `experiments/expression-detection/evaluate.ts:267-319` (main)

- [ ] **Step 1: Add translation loading and passing in runSingle**

Add a `translations` map parameter to `runSingle`:

```typescript
async function runSingle(
  goldEntries: GoldEntry[],
  model: ModelKey,
  promptVersion: string = 'v5',
  reasoning: ReasoningEffort = 'none',
  translations?: Map<string, string>,
): Promise<PredictionEntry[]> {
```

Inside the loop, pass the translation when available — both in the happy path AND the 429 retry path:

```typescript
const translation = translations?.get(entry.id);
const { expressions, raw } = await detectSingle(
  entry.tokens, entry.lang, model, promptVersion as any, reasoning, translation,
);
```

**Important:** The existing 429 retry block (around line 96) also calls `detectSingle`. Update that call identically to include `translation`:

```typescript
// Inside the catch block's 429 retry:
const { expressions, raw } = await detectSingle(
  entry.tokens, entry.lang, model, promptVersion as any, reasoning, translation,
);
```

- [ ] **Step 2: Load translations in main() for v6t runs**

In the `main()` function, after loading the gold set, add:

```typescript
// Load translations for v6t
let translations: Map<string, string> | undefined;
if (promptVersion === 'v6t') {
  const translatedPath = join(__dirname, 'results', 'dataset-gold-translated.json');
  try {
    const translated = JSON.parse(readFileSync(translatedPath, 'utf-8'));
    translations = new Map(translated.map((e: any) => [e.id, e.translation]));
    // Filter gold entries to only those with translations
    const before = goldEntries.length;
    goldEntries = goldEntries.filter(e => translations!.has(e.id));
    if (goldEntries.length < before) {
      console.log(`v6t: skipped ${before - goldEntries.length} entries without translations (${goldEntries.length} remaining)`);
    }
  } catch {
    console.error(`Translation dataset not found at ${translatedPath}. Required for v6t.`);
    process.exit(1);
  }
}
```

Pass `translations` to `runSingle`:

```typescript
predictions = await runSingle(goldEntries, model, promptVersion, reasoning, translations);
```

- [ ] **Step 3: Add F1 to the console summary output**

In the `main()` function after computing `overall`, add F1 to the printed summary:

```typescript
const f1 = overall.precision + overall.recall > 0
  ? 2 * overall.precision * overall.recall / (overall.precision + overall.recall) : 0;
console.log(`F1: ${(f1 * 100).toFixed(1)}%`);
console.log(`Relaxed — P: ${(overall.relaxedPrecision * 100).toFixed(1)}% R: ${(overall.relaxedRecall * 100).toFixed(1)}% F1: ${(overall.relaxedF1 * 100).toFixed(1)}%`);
```

- [ ] **Step 4: Commit**

```bash
git add experiments/expression-detection/evaluate.ts
git commit -m "support v6t translation loading and relaxed metrics in evaluation"
```

---

## Chunk 4: Run Experiments

### Task 6: Re-evaluate v5 baseline with relaxed metrics

**Files:**
- Read: `experiments/expression-detection/results/predictions-single-v5-rmedium-gpt-oss-120b.json`

- [ ] **Step 1: Write a quick re-evaluation script or use node -e**

Load existing predictions JSON, run through `computeMetrics`, print strict vs relaxed. No new API calls needed.

```bash
cd experiments/expression-detection
npx tsx -e "
import { readFileSync } from 'fs';
// ... load predictions, call computeMetrics, print results
"
```

- [ ] **Step 2: Record v5 baseline relaxed numbers in RESULTS.md**

Add a new section to `RESULTS.md` for the v6 experiment series, starting with the v5 relaxed baseline.

### Task 7: Run v6 experiment

- [ ] **Step 1: Run v6 evaluation**

```bash
cd experiments/expression-detection
npx tsx evaluate.ts --mode=single --prompt=v6 --model=gpt-oss-120b --reasoning=medium
```

Expected: new files at `results/eval-single-v6-rmedium-gpt-oss-120b.md` and `results/predictions-single-v6-rmedium-gpt-oss-120b.json`.

- [ ] **Step 2: Check results against success criteria**

Primary: F1 > 65%, precision > 70%. Acceptable: F1 ≥ 63%. Red flag: recall < 55%.

### Task 8: Run v6t experiment

- [ ] **Step 1: Run v6t evaluation**

```bash
cd experiments/expression-detection
npx tsx evaluate.ts --mode=single --prompt=v6t --model=gpt-oss-120b --reasoning=medium
```

Expected: console output noting 2 skipped entries (it-007, it-026). New files at `results/eval-single-v6t-rmedium-gpt-oss-120b.md` and `results/predictions-single-v6t-rmedium-gpt-oss-120b.json`.

- [ ] **Step 2: Check results against success criteria**

Same criteria. Compare v6 vs v6t to isolate translation context effect.

### Task 9: Update RESULTS.md with v6 experiment findings

**Files:**
- Modify: `experiments/expression-detection/RESULTS.md`

- [ ] **Step 1: Add Experiment 5 section**

Add a new section "Experiment 5: Prompt Improvements (v6/v6t)" with:
- Summary table: v5 baseline (strict + relaxed), v6 (strict + relaxed), v6t (strict + relaxed)
- Per-language breakdown for the best-performing variant
- Key learnings
- Updated recommendations if results change the picture

- [ ] **Step 2: Commit all results**

```bash
git add experiments/expression-detection/RESULTS.md experiments/expression-detection/results/
git commit -m "add v6/v6t experiment results"
```
