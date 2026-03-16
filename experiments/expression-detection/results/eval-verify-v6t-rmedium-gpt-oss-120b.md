# Two-Pass Verification Results

Date: 2026-03-16T18:46:17.368Z
Reasoning: medium

## Metrics

| | Strict P | Strict R | Strict F1 | Relaxed P | Relaxed R | Relaxed F1 |
|---|---|---|---|---|---|---|
| Pre-verify | 60.0% | 80.3% | 68.7% | 62.1% | 83.1% | 71.1% |
| Post-verify | 82.5% | 66.2% | 73.4% | 86.0% | 69.0% | 76.6% |

## Verification Summary
- Candidates: 95
- Kept: 57 (60%)
- Rejected: 38 (40%)

## Rejected Candidates

### nl-oo-001: "niks te doen" ✓ CORRECT REJECT
Reason: NO – “niks te doen” is simply the literal combination of “niks” (nothing) and “te doen” (to do), meaning “to do nothing,” which can be understood from the individual words.

### nl-oo-003: "pas later" ✓ CORRECT REJECT
Reason: NO – “pas later” is compositional: “pas” means “only/just” and “later” means “later”, so the phrase simply means “only later” and can be understood from the individual words.

### nl-oo-016: "wat er over is" ⚠️ FALSE REJECT
Reason: NO – “wat er over is” is a regular, compositional construction meaning “what is left / what remains”; its meaning can be inferred from the individual words without needing to learn it as a fixed idiom.

### nl-oo-016: "aan elkaar" ✓ CORRECT REJECT
Reason: NO – “aan elkaar” is just the preposition “aan” plus the pronoun “elkaar” meaning “to each other/together”, a fully compositional phrase that can be understood from its parts.

### nl-oo-030: "geen kans" ✓ CORRECT REJECT
Reason: NO – “geen kans” is simply the literal combination of “geen” (no) and “kans” (chance), so a learner who knows each word would understand the meaning without needing to learn it as a fixed idiom.

### nl-oo-037: "mijn leven lang" ✓ CORRECT REJECT
Reason: NO – “mijn leven lang” is literally “my life long” and a learner who knows *mijn* “my”, *leven* “life”, and *lang* “long” can infer the meaning “for the whole of my life” without needing a special idiomatic definition.

### nl-oo-045: "eenmaal altijd" ✓ CORRECT REJECT
Reason: NO – “eenmaal altijd” is not a set idiom; its meaning (“always, simply”) can be inferred from the individual words “eenmaal” (here used as an intensifier) and “altijd”.

### nl-hd-003: "dat is toch niet normaal" ✓ CORRECT REJECT
Reason: NO – the phrase is fully compositional; each word’s meaning (“that is after all not normal”) combines directly to convey the literal sense without requiring idiomatic knowledge.

### nl-hd-007: "onder alles" ✓ CORRECT REJECT
Reason: NO – “onder alles” is just the literal combination of “onder” (under) and “alles” (everything); its meaning can be inferred directly from the individual words.

### nl-hd-007: "een beetje" ✓ CORRECT REJECT
Reason: NO – “een beetje” is simply the literal combination of “een” (a) and “beetje” (bit/little), meaning “a little” or “somewhat,” and its meaning is clear from the individual words.

### nl-hd-009: "anders dan normaal" ✓ CORRECT REJECT
Reason: NO – “anders dan normaal” is a fully compositional phrase (“different than normal”) whose meaning can be deduced directly from the meanings of *anders*, *dan* and *normaal*.

### nl-hd-016: "opties open houden" ✓ CORRECT REJECT
Reason: NO – “houdt opties open” is a literal, compositional construction meaning “keeps options open,” and its meaning can be inferred directly from the individual words.

### nl-hd-023: "uit het zicht" ✓ CORRECT REJECT
Reason: NO – “uit het zicht” is a literal, compositional phrase meaning “out of sight” (out of the view), and its meaning can be deduced from the individual words “uit” (out of) and “het zicht” (the sight/view).

### nl-hd-025: "bij elkaar komen" ✓ CORRECT REJECT
Reason: NO – “bij elkaar komen” is literally “to come together” and its meaning (“to get together, meet”) can be deduced from the individual words without needing to learn it as a non‑literal idiom.

### de-011: "aus ... heraus" ✓ CORRECT REJECT
Reason: NO – “aus … heraus” is a transparent two‑part preposition meaning “out of …”, so a learner who knows “aus” (out of) and “heraus” (outward) can infer the meaning without memorising it as an idiom.

### de-011: "zum Zeichen" ✓ CORRECT REJECT
Reason: NO – “zum Zeichen” is a literal prepositional phrase meaning “as a sign” (zu + dem + Zeichen), whose meaning can be deduced from the individual words without needing to learn it as an idiom.

### de-011: "nicht zu denken" ✓ CORRECT REJECT
Reason: NO – “nicht zu denken” is simply the negation “not to think” (the infinitive “zu denken” with “nicht”), whose meaning is transparent from the individual words.

### de-015: "zum Zeichen" ✓ CORRECT REJECT
Reason: NO – “zum Zeichen” is a literal prepositional phrase (“as a sign/of a sign”) whose meaning follows directly from the words “zu + dem” and “Zeichen,” so it does not need to be learned as an idiom.

### es-026: "No me digas más" ✓ CORRECT REJECT
Reason: NO – “No me digas más” is a fully compositional sentence: each word’s literal meaning (“don’t tell me more”) combines directly to give the overall sense, so it does not need to be learned as a fixed idiom.

### es-026: "No me digas más" ✓ CORRECT REJECT
Reason: NO – the phrase is compositional: each word (“no” = not, “me” = to me, “digas” = you say/tell, “más” = more) combines directly to mean “don’t tell me any more,” so its meaning can be inferred from the individual words.

### it-004: "da gran tempo" ⚠️ FALSE REJECT
Reason: NO – “da gran tempo” is literally “da” (for/since) + “gran” (great/large) + “tempo” (time), so a learner who knows the words can infer the meaning “for a long time” without needing to treat it as a special idiom.

### it-016: "tiene corrispondenza con" ✓ CORRECT REJECT
Reason: NO – “tiene corrispondenza con” is a literal, compositional expression meaning “keeps correspondence with,” whose meaning can be deduced from the individual words.

### it-017: "Dio sa" ⚠️ FALSE REJECT
Reason: NO – “Dio sa” is simply the literal combination of “Dio” (God) and “sa” (knows), so a learner who knows each word can understand its meaning without needing to treat it as a fixed idiom.

### it-023: "Un po di" ⚠️ FALSE REJECT
Reason: NO – “un po’ di” is simply the literal combination of “un” (a), “po’” (little) and “di” (of), meaning “a little bit of,” and its meaning is transparent from the individual words.

### it-023: "in fretta" ⚠️ FALSE REJECT
Reason: NO – “in fretta” is a straightforward compositional phrase meaning “quickly” or “in a hurry,” which can be understood from the literal meanings of the preposition “in” and the noun “fretta.”

### it-011: "chiede perdono" ✓ CORRECT REJECT
Reason: NO – “chiede perdono” is simply the literal combination of the verb “chiedere” (to ask) and the noun “perdono” (forgiveness), so a learner who knows each word can understand the meaning without needing to treat it as a fixed idiom.

### it-011: "all'orecchio di" ✓ CORRECT REJECT
Reason: NO – “all’orecchio di” is just the preposition a + the article il combined with the noun orecchio and the genitive di, meaning “to/into the ear of”; its meaning is fully compositional.

### it-012: "tanto tempo che" ✓ CORRECT REJECT
Reason: NO – “tanto tempo che” is compositional: a learner who knows *tanto* (“so/very”), *tempo* (“time”) and *che* (“that”) can infer the meaning “so long that…” without needing to treat it as a fixed idiom.

### fr-008: "sorte de" ⚠️ FALSE REJECT
Reason: NO – “sorte de” is a literal, compositional phrase meaning “kind of” that can be understood from the meanings of “sorte” (kind) and “de” (of) without needing to learn it as a fixed idiom.

### fr-008: "suivant l'affiche" ✓ CORRECT REJECT
Reason: NO – “suivant l’affiche” is a literal, compositional phrase meaning “according to the poster,” and its meaning can be inferred directly from the meanings of “suivant” (following/according to) and “l’affiche” (the poster).

### fr-010: "Pourquoi pas" ⚠️ FALSE REJECT
Reason: NO – “pourquoi pas” is literally “why not”, so a learner who knows the meanings of *pourquoi* (“why”) and *pas* (“not”) can infer its meaning without needing to memorize it as a special idiom.

### fr-016: "encore une fois" ⚠️ FALSE REJECT
Reason: NO – “encore une fois” is literally “again/once more” and its meaning follows directly from the words “encore” (again) and “une fois” (one time), so a learner can infer it compositionally.

### fr-017: "de grande vitesse" ✓ CORRECT REJECT
Reason: NO – “de grande vitesse” is a straightforward descriptive phrase meaning “of high speed,” whose meaning can be inferred directly from the individual words without needing to learn it as a fixed idiom.

### fr-018: "en ce moment" ✓ CORRECT REJECT
Reason: NO – “en ce moment” is literally “in this moment,” and a learner who knows the meanings of *en*, *ce* and *moment* can directly infer that it means “at this moment” or “right now.”

### fr-023: "plus tard" ✓ CORRECT REJECT
Reason: NO – “plus tard” is a straightforward adverb meaning “later”; its meaning is directly derived from the literal sense of “plus” (more) + “tard” (late), so a learner who knows the two words can understand it without memorizing it as a fixed idiom.

### fr-027: "en vue" ⚠️ FALSE REJECT
Reason: NO – “en vue” is just the literal prepositional phrase “in view” (i.e., “in sight”), whose meaning can be inferred directly from the words “en” (in) and “vue” (view).

### fr-032: "En attendant" ⚠️ FALSE REJECT
Reason: NO – “en attendant” is a regular compositional phrase meaning “while waiting” (en = while/during + the participle attendant), so a learner who knows the individual words can infer its meaning without needing to memorize it as a fixed idiom.

### it-037: "volesse dire" ✓ CORRECT REJECT
Reason: NO – “volesse dire” is simply the imperfect subjunctive of “volere” plus the infinitive “dire” (“would mean/to seem to say”), a fully compositional verb phrase that can be understood from the meanings of its individual words.

## Remaining False Positives (kept but wrong)
- nl-hd-003: "er nu al" (idiom: already) — YES – “er nu al” is a fixed adverbial expression meaning “already/by now” whose ...
- nl-hd-007: "Onder alles" (collocation: above all) — YES – “onder alles” is a fixed idiomatic expression meaning “above all / most im...
- de-004: "tausendmal recht" (idiom: absolutely right) — YES – “tausendmal recht” is a fixed, idiomatic way to say “absolutely right,” an...
- es-022: "se mordió la lengua" (idiom: bit one's tongue) — YES – “se mordió la lengua” is an idiomatic expression meaning “to keep quiet / ...
- fr-001: "verrons bien" (idiom: we'll see) — YES – “verrons bien” is a fixed, idiomatic way of saying “we’ll see (what happen...
- fr-036: "En voilà" (idiom: “there you go”, “look at that”) — YES – “En voilà” is a fixed, idiomatic construction used to point out or present...
- it-040: "come sei conciato" (idiom: what a state you're in) — YES – “come sei conciato” is an idiomatic, fixed expression meaning “what a stat...
- it-043: "Così detto" (idiom: so‑called) — YES – “così detto” functions as a fixed expression meaning “so‑called” or “as me...