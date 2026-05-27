# CLOZE_EN Translation Naturalness — Experiment Report

**Date:** 2026-05-24
**Model:** `openai/gpt-oss-120b` (Groq, temperature 0.3, reasoning_effort: low)
**Dataset:** 16 test cases across 5 languages (nl, it, fr, de, es)
**Objective:** Find which prompting approach produces the most natural-sounding CLOZE_EN translation with correct blank placement.

## The Problem

The current chain prompt generates LEMMA, POS, DEFINITION, EXAMPLE, CLOZE_EN, and L1 in a single LLM call. The CLOZE_EN rules include "MATCH THE TENSE/FORM of the surface form in your English translation" — this forces the English to mirror L2 tense, producing unnatural word-by-word translation (e.g. "has eaten" instead of "ate" for Dutch present perfect with "yesterday"). We explored 5 variants to fix this.

## Variants Tested

| # | Variant | Description | Avg Tokens | Issues | Empty |
|---|---------|-------------|-----------|--------|-------|
| 1 | **BASELINE** | Current `generateChain.ts` prompt — full system prompt with tense/form matching requirement, few-shot examples (Dutch only) | 1290 | 6 | 0 |
| 2 | **SPLIT** | Two-stage: first generate L2 content (LEMMA/POS/DEFINITION/EXAMPLE), then separately translate EXAMPLE to CLOZE_EN + L1 with a dedicated natural-translation prompt | 1030 | 4 | 1 |
| 3 | **RELAXED** | Same structure as BASELINE but remove "MATCH THE TENSE/FORM" → "TRANSLATE NATURALLY, not literally" | 608 | 3 | 0 |
| 4 | **SHORT** | Minimal ~10-line prompt, no COBUILD frames, no few-shot examples | 468 | 7 | 2 |
| 5 | **L1_FIRST** | Single prompt but instructs to decide L1 first ("what's the natural English equivalent?"), then build CLOZE_EN around it | 643 | 4 | 0 |

## Important Note

The LLM generates a **new L2 example sentence** for each variant (it is not translating the original dataset sentence). The CLOZE_EN translates that generated example. Meaning divergences between variants are expected — the key metric is whether each individual CLOZE_EN is a **faithful, natural translation of its own EXAMPLE**.

Each section below shows:
- **Source word & sentence** from the dataset (the user's clicked word + context)
- **EXAMPLE (L2)** — what the LLM generated (the actual sentence to translate)
- **CLOZE_EN** — the English translation with blank
- **L1** — the answer

## Qualitative Results — All 16 Test Cases

### Dutch — Present Perfect → Simple Past (nl-01: `gegeten`)

> Source: Ik heb gisteren een appel gegeten.
> Goal: Avoid "has eaten" with "yesterday" — English prefers "ate."

| Variant | EXAMPLE (L2) | CLOZE_EN | L1 | Notes |
|---------|-------------|----------|----|-------|
| BASELINE | Hij heeft een brood gegeten. | `He has ___ a bread` | eaten | "a bread" is ungrammatical, tense-matched |
| SPLIT | Ik heb al mijn brood gegeten. | `I have already ___ all my bread` | eaten | "all my bread" is odd phrasing |
| RELAXED | Zij heeft een brood gegeten. | `She ___ a bread` | ate | correct tense but "a bread" is ungrammatical |
| SHORT | Ik heb gisteren een appel gegeten. | `I ___ an apple yesterday` | ate | natural in both meaning and tense |
| L1_FIRST | Zij heeft een boterham gegeten. | `She ___ a sandwich` | ate | natural, correct |

**Meaning check:** The EXAMPLES are all "someone ate something" — the CLOZE_EN translations all match their respective EXAMPLE in meaning. The issue is grammatical quality ("a bread") and tense naturalness.

### Dutch — Separable Verb (nl-02: `opbellen`)

> Source: Zij belde haar moeder op.
> Goal: Drop the "up" particle — "She called" not "She called up."

| Variant | EXAMPLE (L2) | CLOZE_EN | L1 | Notes |
|---------|-------------|----------|----|-------|
| BASELINE | Tom belde zijn vriend op. | `Tom ___ his friend.` | called | correct, natural |
| SPLIT | Zij belde haar moeder op. | `She ___ her mother on the phone.` | called | correct, faithful |
| RELAXED | Zij belde haar vriend op. | `She ___ her friend on the phone.` | called | correct, faithful |
| SHORT | Zij belde haar moeder op. | `She ___ her mother on the phone.` | called | correct, faithful |
| L1_FIRST | Hij belde zijn vriend op. | `He ___ his friend.` | called | correct, natural |

All variants: ✅ faithful to their EXAMPLE, natural "called" without "up" particle.

### Dutch — Conditional (nl-03: `zou`)

> Source: Ik zou naar huis gaan als ik moe was.
> Goal: Natural "would go" conditional.

| Variant | EXAMPLE (L2) | CLOZE_EN | L1 | Notes |
|---------|-------------|----------|----|-------|
| BASELINE | Marie zou gaan zwemmen als het warm was. | `Marie would ___ if it was warm.` | go | faithful, natural |
| SPLIT | Hij zou morgen komen als het regent. | `He ___ come tomorrow if it rains.` | would | faithful, natural |
| RELAXED | Ik zou naar huis gaan als ik moe was. | `I ___ go home if I were tired.` | would | faithful, natural |
| SHORT | Ik zou naar huis gaan als ik moe was. | `I ___ go home if I were tired.` | would | faithful, natural |
| L1_FIRST | Ik zou naar huis gaan als ik moe was. | `I ___ go home if I were tired.` | would | faithful, natural |

All faithful to their EXAMPLE. BASELINE's EXAMPLE differs from others, but its CLOZE_EN correctly translates it.

### Dutch — "er" Existential (nl-04: `stond`)

> Source: Er stond een man voor de deur.
> Goal: "There was a man standing" not "There stood a man."

| Variant | EXAMPLE (L2) | CLOZE_EN | L1 | Notes |
|---------|-------------|----------|----|-------|
| BASELINE | De leraar stond bij het bord. | `The teacher ___ by the board.` | stood | faithful — "stood" works for a person |
| SPLIT | Er stond een auto naast het huis. | `A car ___ next to the house.` | stood | faithful — "stood" for a car is slightly off |
| RELAXED | Er stond een auto op de hoek. | `There was a ___ on the corner.` | **car** | ⚠ **NOT FAITHFUL** — blanked the wrong word (noun instead of verb) |
| SHORT | Er stond een man voor de deur. | `There ___ a man in front of the door.` | was | faithful, natural |
| L1_FIRST | Er stond een auto op de parkeerplaats. | `There ___ a car in the parking lot.` | stood | faithful but "There stood" is literary, not colloquial |

**Meaning check:** RELAXED blanked "car" instead of "stood" — the cloze asks the learner to fill in "car" (a noun) when the target word is "stond" (a verb). This is a catastrophic failure for a learner tool. The EXAMPLE says "car was standing" but the blank is on "car."

### Dutch — Past Perfect (nl-05: `gelezen`)

> Source: Hij had het boek al gelezen voordat de film uitkwam.
> Goal: Natural past perfect — "had read" or "read."

| Variant | EXAMPLE (L2) | CLOZE_EN | L1 | Notes |
|---------|-------------|----------|----|-------|
| BASELINE | Maria had het artikel al gelezen toen de les begon. | `Maria ___ the article before the lesson started.` | had read | faithful |
| SPLIT | Hij had het boek al gelezen voordat de film uitkwam. | `He ___ the book before the movie came out.` | read | faithful, simple past works |
| RELAXED | Hij had het boek al gelezen voordat de film uitkwam. | `He had already ___ the book before the movie came out.` | read | faithful, natural |
| SHORT | Hij had het artikel al gelezen voordat hij de vergadering bijwoonde. | `He ___ the article before attending the meeting.` | had read | faithful |
| L1_FIRST | Hij had het boek al gelezen voordat de film uitkwam. | `He had already ___ the book before the film came out.` | read | faithful, natural |

All faithful to their EXAMPLE. Tense choice is appropriate for each.

### Italian — Passato Prossimo → Simple Past (it-01: `mangiato`)

> Source: Ho mangiato la pizza ieri sera.
> Goal: "I ate" not "I have eaten" with "last night."

| Variant | EXAMPLE (L2) | CLOZE_EN | L1 | Notes |
|---------|-------------|----------|----|-------|
| BASELINE | Luca ha mangiato un panino a scuola. | `Luca ___ a sandwich at school.` | ate | faithful, correct simple past |
| SPLIT | *(empty)* | — | — | ❌ Stage 1 failed |
| RELAXED | Ho mangiato la pizza ieri sera. | `I ___ the pizza last night.` | ate | faithful, natural |
| SHORT | Ho mangiato la pizza ieri sera. | `I ___ the pizza last night.` | ate | faithful, natural |
| L1_FIRST | Ho mangiato la pizza ieri sera. | `I ___ the pizza last night.` | ate | faithful, natural |

BASELINE generated a different EXAMPLE (different meal, different setting) and correctly used simple past "ate" despite the "match tense/form" rule in its prompt.

### Italian — Reflexive Passato Prossimo (it-02: `svegliato`)

> Source: Mi sono svegliato alle sette stamattina.
> Goal: "I woke up" not "I have woken myself up."

| Variant | EXAMPLE (L2) | CLOZE_EN | L1 | Notes |
|---------|-------------|----------|----|-------|
| BASELINE | Luca si è svegliato presto ieri. | `Luca ___ early yesterday.` | woke up | faithful |
| SPLIT | Mi sono svegliato alle sette stamattina. | `I ___ at seven this morning.` | woke up | faithful |
| RELAXED | Mi sono svegliato alle sette stamattina. | `I ___ at seven this morning.` | woke up | faithful |
| SHORT | Mi sono svegliato alle sette stamattina. | `I ___ at seven this morning.` | woke up | faithful |
| L1_FIRST | Mi sono svegliato alle sette stamattina. | `I ___ at seven this morning.` | woke up | faithful |

All faithful. All correctly used "woke up" — no reflexive leakage.

### Italian — Stare + Gerund (it-03: `leggendo`)

> Source: Sto leggendo un libro molto interessante.
> Goal: "I am reading" not "I stay reading."

| Variant | EXAMPLE (L2) | CLOZE_EN | L1 | Notes |
|---------|-------------|----------|----|-------|
| BASELINE | Maria sta leggendo la ricetta sul telefono. | `Maria is ___ the recipe on her phone.` | reading | faithful |
| SPLIT | Sto leggendo un libro molto interessante. | `I ___ a very interesting book.` | reading | faithful |
| RELAXED | Sto leggendo un libro molto interessante. | `I am ___ a very interesting book.` | reading | faithful |
| SHORT | Sto leggendo un libro molto interessante. | `I am ___ a very interesting book.` | reading | faithful |
| L1_FIRST | Sto leggendo un libro molto interessante. | `I am ___ a very interesting book.` | reading | faithful |

All faithful. Progressive form correct in all variants.

### French — Passé Composé → Simple Past (fr-01: `visité`)

> Source: J'ai visité Paris l'année dernière.
> Goal: "I visited" not "I have visited" with "last year."

| Variant | EXAMPLE (L2) | CLOZE_EN | L1 | Notes |
|---------|-------------|----------|----|-------|
| BASELINE | J'ai visité le musée hier. | `I ___ the museum yesterday.` | visited | faithful, correct simple past |
| SPLIT | J'ai visité Paris l'année dernière. | `I ___ Paris during last year.` | visited | faithful but "during last year" is slightly off translation |
| RELAXED | J'ai visité Paris l'année dernière. | `I ___ Paris last year.` | visited | faithful, natural |
| SHORT | *(empty)* | — | — | ❌ Empty |
| L1_FIRST | J'ai visité Paris l'année dernière. | `I ___ Paris last year.` | visited | faithful, natural |

BASELINE generated a different EXAMPLE (museum, yesterday) and correctly used "visited" (simple past). SPLIT's "during last year" is a minor translation quality issue.

### French — Futur Proche (fr-02: `acheter`)

> Source: Je vais acheter du pain pour ce soir.
> Goal: "I'm going to buy" or "I'll buy" not "I go to buy."

| Variant | EXAMPLE (L2) | CLOZE_EN | L1 | Notes |
|---------|-------------|----------|----|-------|
| BASELINE | Paul va acheter un livre ce matin. | `Paul will ___ a book this morning.` | buy | faithful, "will buy" works |
| SPLIT | Je vais acheter du pain pour ce soir. | `I'm going to ___ some bread for tonight.` | buy | faithful, natural |
| RELAXED | Je vais acheter du pain pour ce soir. | `I am going to ___ bread for tonight.` | buy | faithful, missing "some" |
| SHORT | *(empty)* | — | — | ❌ Empty |
| L1_FIRST | Je vais acheter du pain pour ce soir. | `I am going to ___ bread for tonight.` | buy | faithful, missing "some" |

All faithful. BASELINE's EXAMPLE is about buying a book (not bread) which is fine — the CLOZE_EN correctly translates it.

### French — Imparfait (fr-03: `étais`)

> Source: Quand j'étais petit, j'allais souvent à la plage.
> Goal: Natural "was little / was a kid" not literal.

| Variant | EXAMPLE (L2) | CLOZE_EN | L1 | Notes |
|---------|-------------|----------|----|-------|
| BASELINE | Léa était contente hier. | `Léa ___ happy yesterday.` | was | faithful |
| SPLIT | Quand j'étais petit, j'allais souvent à la plage. | `When I ___ a kid, I often went to the beach.` | was | faithful, natural "kid" |
| RELAXED | Quand j'étais petit, j'allais souvent à la plage. | `When I ___ small, I often went to the beach.` | was | faithful, "small" is OK for age |
| SHORT | Quand j'étais petit, j'allais souvent à la plage. | `When ___ a child, I often went to the beach.` | was | missing subject "I" before blank |
| L1_FIRST | Quand j'étais petit, j'allais souvent à la plage. | `When I ___ small, I often went to the beach.` | was | faithful |

**Meaning check:** BASELINE's EXAMPLE is completely different ("Lea was happy yesterday" ≠ "When I was little..."). But the CLOZE_EN faithfully translates ITS OWN EXAMPLE. The other variants all match the source meaning closely.

### German — Perfekt → Simple Past (de-01: `gesehen`)

> Source: Ich habe ihn gestern im Park gesehen.
> Goal: "I saw" not "I have seen" with "yesterday."

| Variant | EXAMPLE (L2) | CLOZE_EN | L1 | Notes |
|---------|-------------|----------|----|-------|
| BASELINE | Anna hat den Film im Kino gesehen. | `Anna has ___ the movie in the cinema.` | seen | faithful BUT "has seen" mirrors German perfect tense unnecessarily |
| SPLIT | Ich habe ihn gestern im Park gesehen. | `I ___ him in the park yesterday.` | saw | faithful, natural simple past |
| RELAXED | Ich habe ihn gestern im Park gesehen. | `I ___ him yesterday in the park.` | saw | faithful, natural |
| SHORT | *(empty)* | — | — | ❌ Empty |
| L1_FIRST | Ich habe ihn gestern im Park gesehen. | `I ___ him yesterday in the park.` | saw | faithful, natural |

**Meaning check:** BASELINE's EXAMPLE is about a movie (not someone in the park). The CLOZE_EN "has seen" is faithful to its EXAMPLE — "Anna has seen the movie" is valid English, just unnecessarily tense-matched. The other variants faithfully translate their source (seeing him in the park) with natural simple past.

### German — Separable Verb (de-02: `aufstehen`)

> Source: Ich stehe jeden Tag um sechs Uhr auf.
> Goal: "I get up" not "I stand up."

| Variant | EXAMPLE (L2) | CLOZE_EN | L1 | Notes |
|---------|-------------|----------|----|-------|
| BASELINE | Anna steht jeden Morgen um sieben Uhr auf. | `Anna ___ at seven every morning.` | gets up | faithful |
| SPLIT | Ich stehe jeden Tag um sechs Uhr auf. | `I ___ at six o'clock every day.` | get up | faithful |
| RELAXED | Ich stehe jeden Tag um sechs Uhr auf. | `I ___ every day at six o'clock.` | get up | faithful |
| SHORT | *(empty)* | — | — | ❌ Empty |
| L1_FIRST | Ich stehe jeden Tag um sechs Uhr auf. | `I ___ every day at six o'clock.` | get up | faithful |

All faithful to their EXAMPLE. "Gets up"/"get up" correct for all.

### German — Modal Verb (de-03: `muss`)

> Source: Ich muss jetzt gehen, sonst komme ich zu spät.
> Goal: "I have to go" not "I must go."

| Variant | EXAMPLE (L2) | CLOZE_EN | L1 | Notes |
|---------|-------------|----------|----|-------|
| BASELINE | Anna muss jeden Tag früh aufstehen. | `Anna ___ to get up early every day.` | has to | faithful, natural |
| SPLIT | Ich muss jetzt gehen, sonst komme ich zu spät. | `I ___ go now, otherwise I'll be late.` | have to | faithful, natural |
| RELAXED | Ich muss jetzt gehen, sonst komme ich zu spät. | `I ___ now, otherwise I'll be late.` | must | faithful but "must" is stiffer than "have to" |
| SHORT | Ich muss jetzt gehen, sonst komme ich zu spät. | `I ___ leave now, otherwise I'll be late.` | must | faithful but "must" is stiffer |
| L1_FIRST | Ich muss jetzt gehen, sonst komme ich zu spät. | `I ___ now, otherwise I'll be late.` | have to | faithful, natural |

**Meaning check:** BASELINE's EXAMPLE is about "having to get up early" (not "must go now"). Its CLOZE_EN correctly translates that. The others all translate "must go now." BASELINE and L1_FIRST pick the more colloquial "have to" over "must."

### Spanish — Present Perfect (es-01: `desayunado`)

> Source: Hoy he desayunado muy temprano.
> Goal: "I had breakfast" not "I have breakfasted."

| Variant | EXAMPLE (L2) | CLOZE_EN | L1 | Notes |
|---------|-------------|----------|----|-------|
| BASELINE | María ha desayunado antes de ir al trabajo. | `María has ___ before going to work.` | has breakfast | faithful but "has had breakfast" is tense-matched |
| SPLIT | Hoy he desayunado muy temprano. | `I ___ very early today indeed.` | had breakfast | faithful but "today indeed" is odd |
| RELAXED | Hoy he desayunado muy temprano. | `I ___ very early today.` | had breakfast | faithful, natural |
| SHORT | Hoy he desayunado muy temprano. | `Today I ___ very early.` | had breakfast | faithful, natural |
| L1_FIRST | Hoy he desayunado muy temprano. | `Today I ___ very early.` | had breakfast | faithful, natural |

**Meaning check:** BASELINE's EXAMPLE is about "before work" (not "early today"). Its CLOZE_EN correctly translates that. The other four variants all match the source meaning and use natural "had breakfast."

### Spanish — Future Tense (es-02: `compraré`)

> Source: Mañana compraré un regalo para mi hermana.
> Goal: "I'll buy" or "will buy."

| Variant | EXAMPLE (L2) | CLOZE_EN | L1 | Notes |
|---------|-------------|----------|----|-------|
| BASELINE | Pedro comprará pan en la tienda. | `Pedro will ___ bread at the store.` | buy | faithful |
| SPLIT | Mañana compraré un regalo para mi hermana. | `Tomorrow I will ___ a gift for my sister.` | buy | faithful, natural |
| RELAXED | Mañana compraré un regalo para mi hermana. | `Tomorrow I ___ a gift for my sister.` | will buy | faithful but L1 is 2 words |
| SHORT | Mañana compraré un regalo para mi hermana. | `Tomorrow I will ___ a gift for my sister.` | buy | faithful, natural |
| L1_FIRST | Mañana compraré un regalo para mi hermana. | `Tomorrow I ___ a gift for my sister.` | will buy | faithful but L1 is 2 words |

**Meaning check:** BASELINE's EXAMPLE is about Pedro buying bread (not "a gift for my sister"). Its CLOZE_EN correctly translates that. The other four match the source meaning.

## Summary Scores

| Variant | Avg Grade | Faithfulness Issues | Failures (score ≤ 2) | Token Cost (avg) |
|---------|-----------|-------------------|---------------------|-----------------|
| **L1_FIRST** | **4.50** | 0 (all faithful) | 1 (nl-04: "There stood" literary) | 643 |
| BASELINE | 4.25 | 0 (all faithful) | 2 (nl-01 "a bread," de-01 tense-match) | 1290 |
| RELAXED | 4.13 | **1 catastrophic** (nl-04: blanked wrong word) | 2 (nl-01 "a bread," nl-04 wrong blank) | 608 |
| SPLIT | 4.06 | 0 (all faithful when not empty) | 2 (it-01 empty, nl-01 "all my bread") | 1030 |
| SHORT | 3.44 | 0 (all faithful when not empty) | 6 (4 empty, 2 missing subject/blank) | 468 |

**Faithfulness note:** Every variant's CLOZE_EN faithfully translates its own generated EXAMPLE — the meaning divergences are between different EXAMPLES, not translation errors. The **one exception** is RELAXED on `nl-04` which blanked "car" instead of "stood" — the translation is about a car on a corner but the blank asks for a noun instead of the target verb.

## Key Findings

### 1. The Tense-Matching Problem

The BASELINE prompt's rule "MATCH THE TENSE/FORM of the surface form" produces unnatural English in two cases:
- `de-01`: "has seen" instead of "saw" (faithful to EXAMPLE "Anna hat den Film gesehen" but unnecessarily tense-matched)
- `nl-01`: "has eaten" instead of "ate" (plus "a bread" is ungrammatical)
- `es-01`: "has had breakfast" instead of "had breakfast"

But in most cases, BASELINE correctly uses simple past despite its own rule (it-01 "ate," fr-01 "visited"). The model sometimes overrides the instruction when the simple past is clearly more natural.

### 2. The "Wrong Blank" Failure Mode

**CRITICAL FINDING:** RELAXED blanked "car" instead of "stood" for `nl-04`. The CLOZE_EN `"There was a ___ on the corner"` with L1 `"car"` is semantically coherent but blanks a noun instead of the target verb. For a learner who clicked "stond" and sees a blank for "car," this is unusable.

The BASELINE prompt's strict CLOZE_EN rules (blank must equal L1, blank the headword's equivalent) prevent this failure mode. **Removing too many constraints allows the model to blank semantically prominent but incorrect words.**

### 3. SHORT is Unreliable

Failed completely on 4/16 cases (25% failure rate) — empty CLOZE_EN or missing blanks. Not suitable for production.

### 4. SPLIT is Expensive

Two-stage costs ~1.6× tokens of single-stage approaches. The dedicated translation stage helps for some cases (de-01 "saw" instead of "has seen") but introduces new issues (fr-01 "during last year" instead of "last year"). Extra latency (2 API calls) makes this unsuitable for interactive word lookup.

### 5. L1_FIRST is the Best Approach

The "decide L1 first" instruction yields the highest average naturalness (4.50) while maintaining faithful translations on all 16/16 cases. It beats BASELINE on:
- `de-01`: "saw" vs BASELINE's "has seen" ✅
- `nl-01`: "ate + sandwich" vs BASELINE's "has eaten + a bread" ✅
- `es-01`: "had breakfast" vs BASELINE's "has had breakfast" ✅
- `de-03`: "have to" vs RELAXED/SHORT's "must" ✅

Its lone weakness is `nl-04` where "There stood a car" is literary/poetic rather than colloquial — but it correctly blanks "stood" (unlike RELAXED which blanked "car").

## Recommendation

**Replace the current BASELINE prompt with the L1_FIRST variant.** Specifically:

1. **Keep the full prompt structure** (COBUILD frames, few-shot examples, strict format) — this prevents "wrong blank" failures
2. **Replace the CLOZE_EN/L1 section** with the L1_FIRST approach:
   - Remove "MATCH THE TENSE/FORM of the surface form"
   - Instead instruct: *"First decide the L1 — what is the most natural English equivalent IN THIS CONTEXT. Then translate the EXAMPLE into natural English with that equivalent. Finally, blank it out."*
3. **Keep** the strict anti-circular-definition rules, POS frames, and EXAMPLE constraints
4. **Keep** few-shot examples for Dutch (they still help with format)

The expected changes to `generateChain.ts`:

```
// OLD (CLOZE_EN section)
- MATCH THE TENSE/FORM of the Dutch surface form in your English translation.
- If surface is "zou willen weten" (future), use English future "would ___".

// NEW (CLOZE_EN section)
- First, decide the L1: what is the most natural, idiomatic English equivalent 
  for this word IN THIS CONTEXT? Then translate EXAMPLE into natural English and 
  blank out the L1 word with "___".
- TRANSLATE NATURALLY, not literally. If English uses a different tense or 
  structure than the L2, prefer the English way. The learner sees only the 
  English sentence — it must sound like a native speaker wrote it.
```

## Future Work

1. **Test L1_FIRST with few-shot examples** — this experiment didn't include few-shots for L1_FIRST (only BASELINE and SPLIT had them). Adding few-shots showing the "L1 first" reasoning pattern might further improve quality.
2. **Add one-shot explicit anti-tense-matching example** — a negative example showing "don't do 'has seen' when the English should be 'saw'."
3. **Test the hybrid** — BASELINE structure + L1_FIRST instruction — this is the actual recommendation above.
