# Two-Pass Verification Results

Date: 2026-03-19T11:11:44.632Z
Reasoning: medium

## Metrics

| | Strict P | Strict R | Strict F1 | Relaxed P | Relaxed R | Relaxed F1 |
|---|---|---|---|---|---|---|
| Pre-verify | 49.6% | 78.9% | 60.9% | 54.9% | 87.3% | 67.4% |
| Post-verify | 68.6% | 67.6% | 68.1% | 74.3% | 73.2% | 73.8% |

## Verification Summary
- Candidates: 113
- Kept: 70 (62%)
- Rejected: 43 (38%)

## Rejected Candidates

### nl-oo-016: "wat er over is" ⚠️ FALSE REJECT
Reason: NO – “wat er over is” is a regular compositional construction meaning “what is left / what remains,” and its meaning can be inferred from the individual words without needing to learn it as a fixed idiom.

### nl-oo-023: "met je terug" ✓ CORRECT REJECT
Reason: NO – “met je terug” is simply the literal combination of the preposition met (“with”), the pronoun je (“you”) and the adverb terug (“back”), whose meaning (“back with you”) can be inferred from the individual words.

### nl-oo-037: "mijn leven lang" ✓ CORRECT REJECT
Reason: NO – “mijn leven lang” is literally “my life long” and its meaning (“for the whole of my life”) can be inferred directly from the individual words, so it does not need to be learned as a separate idiom.

### nl-oo-045: "het laatste woord" ⚠️ FALSE REJECT
Reason: NO – “het laatste woord” is compositional; a learner can infer the meaning “the last word / final say” from the individual words without needing to memorize it as a fixed idiom.

### nl-oo-047: "liet … rusten" ✓ CORRECT REJECT
Reason: NO – “liet rusten” is compositional (literally “let … rest”), so a learner who knows “laten” (to let) and “rusten” (to rest) can infer the meaning without needing to memorize it as a fixed idiom.

### nl-oo-049: "Da's beter dan helder" ✓ CORRECT REJECT
Reason: NO – “Da’s beter dan helder” is compositional (“That’s better than clear”), so a learner who knows the meanings of “da’s”, “beter”, “dan” and “helder” can understand it without needing to memorize it as an idiom.

### nl-oo-049: "Houden we het zo" ✓ CORRECT REJECT
Reason: NO – “Houden we het zo” is a literal, compositional question meaning “Should we keep it that way?” and its meaning can be inferred directly from the individual words.

### nl-hd-002: "net zo nietszeggend" ✓ CORRECT REJECT
Reason: NO – “net zo nietszeggend” is a fully compositional phrase meaning “just as meaningless,” where each word’s meaning combines transparently without requiring idiomatic knowledge.

### nl-hd-002: "net zo" ✓ CORRECT REJECT
Reason: NO – “net zo” is a compositional adverbial phrase meaning “just as” or “equally”; its meaning can be inferred directly from the individual words “net” (just) and “zo” (so).

### nl-hd-007: "voor de klas staan" ✓ CORRECT REJECT
Reason: NO – “voor de klas stond” is a literal, compositional phrase meaning “stood in front of the class,” and its meaning can be inferred directly from the individual words.

### nl-hd-007: "slaat het fundament weg onder" ✓ CORRECT REJECT
Reason: NO – “slaat het fundament weg onder” is a literal, compositional metaphor (“knocks the foundation away under …”) whose meaning can be inferred from the individual words, not a fixed idiom that must be learned as a unit.

### nl-hd-007: "Geloof je er nog in" ✓ CORRECT REJECT
Reason: NO – “Geloof je er nog (in)?” is a regular, compositional question (“Do you still believe in it?”) whose meaning follows directly from the individual words.

### nl-hd-007: "voor de klas staan" ✓ CORRECT REJECT
Reason: NO – “voor de klas stond” is a literal, compositional phrase meaning “stood in front of the class,” and its meaning can be inferred directly from the individual words.

### nl-hd-009: "de indruk" ✓ CORRECT REJECT
Reason: NO – “de indruk” is simply the noun “indruk” (impression) with its definite article, so a learner who knows the word “indruk” would understand the meaning without needing to treat it as a fixed idiom.

### nl-hd-016: "houdt nog opties open" ✓ CORRECT REJECT
Reason: NO – “houdt nog opties open” is a literal, compositional construction (“keeps options still open”) that can be understood directly from the meanings of the individual words.

### nl-hd-023: "uit het zicht" ✓ CORRECT REJECT
Reason: NO – “het zicht” is simply the literal phrase “the view/sight”; its meaning follows directly from the individual words and does not require idiomatic knowledge.

### nl-hd-025: "bij elkaar komen" ✓ CORRECT REJECT
Reason: NO – “bij elkaar komen” is literally “to come together” (i.e., to meet or gather), so a learner who knows “bij” (by/near), “elkaar” (each other) and “komen” (to come) can infer its meaning without needing to memorize it as an idiom.

### de-004: "für sich" ✓ CORRECT REJECT
Reason: NO – “für sich” is simply the preposition für (“for”) combined with the reflexive pronoun sich (“oneself”), so a learner who knows each word can infer the meaning “to/for oneself” without needing to memorize it as a fixed idiom.

### de-004: "noch immer" ✓ CORRECT REJECT
Reason: NO – “noch immer” is a compositional adverbial phrase meaning “still” (still + always) that can be understood from the meanings of “noch” and “immer” without needing to learn it as an idiom.

### de-014: "ein wenig" ✓ CORRECT REJECT
Reason: NO – “ein wenig” is simply the literal combination of “ein” (a) and “wenig” (little) meaning “a little,” which can be understood directly from the meanings of the individual words.

### de-015: "zum Zeichen" ✓ CORRECT REJECT
Reason: NO – “zum Zeichen” is a regular compositional prepositional phrase meaning “as a sign of,” which can be understood from the meanings of “zu + dem” and “Zeichen” without needing idiomatic knowledge.

### es-030: "dé aviso" ✓ CORRECT REJECT
Reason: NO – “dé aviso” is simply the imperative form of the literal verb phrase “dar aviso” (“to give notice”); its meaning follows directly from the meanings of “dar” and “aviso” and does not require idiomatic knowledge.

### es-047: "en aquel momento" ✓ CORRECT REJECT
Reason: NO – “en aquel momento” is a straightforward prepositional phrase meaning “at that moment,” whose meaning can be deduced directly from the individual words.

### it-013: "Per sua bontà" ✓ CORRECT REJECT
Reason: NO – “per sua bontà” is a fully compositional phrase (“for his/her goodness”), whose meaning can be deduced directly from the individual words without needing to learn it as a fixed idiom.

### it-017: "Dio sa" ⚠️ FALSE REJECT
Reason: NO – “Dio sa” is literally “God knows”, and a learner who knows the words “Dio” (God) and “sa” (knows) can infer its meaning without needing to treat it as a non‑compositional idiom.

### it-018: "abbiate giudizio" ⚠️ FALSE REJECT
Reason: NO – “abbiate giudizio” is simply the imperative “have judgment” (i.e., “use your judgment”), which can be understood directly from the meanings of “abbiate” and “giudizio” without needing to learn it as a fixed idiom.

### it-020: "non s'ha da fare" ⚠️ FALSE REJECT
Reason: NO – “non s’ha da fare” is just the regular negative impersonal construction “non si ha da + infinitive” (“there is no need to / must not”), which can be understood from the meanings of the individual words and the grammar, not a fixed idiom.

### it-023: "po di" ✓ CORRECT REJECT
Reason: NO – “po di” is simply the partitive “po’” (little) plus the preposition “di” (“of”), a fully compositional construction that can be understood from the meanings of the individual words.

### it-023: "in fretta" ⚠️ FALSE REJECT
Reason: NO – “in fretta” is a literal, compositional phrase meaning “in a hurry/quickly,” and its meaning can be inferred directly from the meanings of “in” and “fretta.”

### it-012: "Tanto tempo che non" ✓ CORRECT REJECT
Reason: NO – “tanto tempo che non” is a regular comparative construction (“so much time that not…”) whose meaning follows from the literal meanings of “tanto tempo” (so much time), “che” (that) and “non” (not), so a learner can infer it without memorising it as an idiom.

### fr-002: "ne put s'empêcher de" ✓ CORRECT REJECT
Reason: NO – “ne put s'empêcher de” is just the past‑historic form of the compositional construction “ne pouvoir s'empêcher de” (“could not refrain from”), whose meaning follows directly from the individual words.

### fr-008: "sorte de" ⚠️ FALSE REJECT
Reason: NO – “sorte de” is a literal, compositional phrase meaning “kind of” that can be understood from the meanings of “sorte” (kind) and “de” (of) without needing to learn it as a fixed idiom.

### fr-008: "sorte de" ⚠️ FALSE REJECT
Reason: NO – “sorte de” is a literal, compositional phrase meaning “kind of” that can be understood from the meanings of “sorte” (kind) and “de” (of) without needing to learn it as a fixed idiom.

### fr-014: "prononcer une parole" ✓ CORRECT REJECT
Reason: NO – “prononcer une parole” is a literal, compositional phrase meaning “to utter a word”; its meaning can be inferred directly from the meanings of “prononcer” (to utter) and “une parole” (a word).

### fr-018: "En ce moment" ✓ CORRECT REJECT
Reason: NO – “en ce moment” is a straightforward compositional phrase meaning “in this moment” that can be understood directly from the meanings of “en”, “ce” and “moment”.

### fr-026: "maître de lui" ✓ CORRECT REJECT
Reason: NO – “maître de lui” is a literal, compositional phrase meaning “master of himself” (i.e., self‑controlled) and its meaning can be inferred directly from the individual words.

### fr-026: "froncé le sourcil" ✓ CORRECT REJECT
Reason: NO – “froncer le sourcil” is a literal, compositional expression (“to furrow the eyebrow”) whose meaning can be inferred directly from the meanings of *froncer* and *le sourcil*.

### fr-028: "aviez l'habitude de faire" ✓ CORRECT REJECT
Reason: NO – “aviez l'habitude de faire” is a regular compositional construction meaning “you used to have the habit of doing,” which can be understood from the literal meanings of “avoir,” “l'habitude,” “de,” and “faire.”

### fr-028: "aviez l'habitude de" ✓ CORRECT REJECT
Reason: NO – “aviez l'habitude de faire” is a regular compositional construction meaning “you used to have the habit of doing,” which can be understood from the literal meanings of “avoir,” “l'habitude,” “de,” and “faire.”

### fr-038: "en sens inverse" ✓ CORRECT REJECT
Reason: NO – “en sens inverse” is a literal, compositional phrase meaning “in the opposite direction,” whose meaning can be inferred directly from the individual words.

### fr-036: "Plus de" ✓ CORRECT REJECT
Reason: NO – “plus de” is a regular comparative construction meaning “more than” (e.g., “plus de mille livres” = “more than a thousand pounds”), which can be understood from the meanings of “plus” (more) and “de” (of) without needing to learn it as a fixed idiom.

### it-043: "Così detto" ✓ CORRECT REJECT
Reason: NO – “così detto” is literally “so said”/“as said” and its meaning can be inferred from the individual words, so it does not require learning as a fixed idiom.

### it-037: "con un certo viso" ✓ CORRECT REJECT
Reason: NO – “con un certo viso” is a fully compositional phrase (“with a certain face”) whose meaning can be inferred directly from the individual words, not an idiom or fixed expression.

## Remaining False Positives (kept but wrong)
- nl-oo-030: "geen kans gekregen" (collocation: didn't get a chance) — undefined...
- nl-oo-037: "sinds jaar en dag" (fixed collocation: for years on end / for a long time) — YES – “sinds jaar en dag” is a fixed idiomatic expression meaning “for a very lo...
- nl-oo-037: "dikke vriend" (fixed collocation: close/good friend) — YES – “dikke vriend” is an idiomatic Dutch expression meaning “a close/best frie...
- nl-oo-050: "een glimp gezien van" (idiom: caught a glimpse of) — undefined...
- nl-oo-050: "kost u het leven" (idiom: will cost you your life) — YES – “kost u het leven” is a figurative expression meaning “will cost you your ...
- nl-hd-007: "voor de klas staan" (idiom: to be a teacher, to teach) — NO – “voor de klas stond” is a literal, compositional phrase meaning “stood in f...
- de-011: "nicht zu denken" (idiom: out of the question, not to be considered) — undefined...
- de-015: "zuckte die Achseln" (idiom: shrugged her shoulders) — YES – “zuckte die Achseln” is a set expression meaning “to shrug (one’s shoulder...
- es-022: "se mordió la lengua" (idiom: bit one's tongue / held back from speaking) — undefined...
- it-016: "tiene corrispondenza" (fixed collocation: maintains correspondence/corresponds with) — YES – “tenere corrispondenza” is a fixed collocation meaning “to correspond (wit...
- fr-008: "États de l'Union" (fixed proper noun collocation: the United States / the Union) — YES – “États de l'Union” is a fixed proper‑name expression (the French name for ...
- fr-008: "États de l'Union" (fixed collocation: the United States/the Union) — YES – “États de l'Union” is a fixed proper‑name expression (the French name for ...
- fr-014: "prononcer une parole" (fixed phrase: utter a word, as part of "sans prononcer une parole" meaning without saying a word) — NO – “prononcer une parole” is a literal, compositional phrase meaning “to utter...
- fr-022: "n'y a pas moyen" (idiom: there's no way) — YES – “il n’y a pas moyen (de …)” is a fixed, idiomatic construction meaning “th...
- fr-036: "En voilà" (idiom: look at that / what a case of) — YES – “En voilà” is a fixed, idiomatic way of saying “there you have (it/these)”...
- it-039: "Oh povera me" (fixed expression: oh poor me / woe is me) — undefined...
- it-040: "come sei conciato" (idiom: what a state you're in) — YES – “come sei conciato” is an idiomatic, figurative expression meaning “what a...
- it-043: "gli andò dietro" (idiom: followed him) — YES – “gli andò dietro” (literally “went behind him”) is a fixed idiomatic const...