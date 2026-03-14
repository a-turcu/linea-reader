# Reverse Idiom Detection Evaluation

Date: 2026-03-14T16:47:10.790Z
Method: Detect idioms in English translation, map back via alignments
Model: gpt-oss-120b, Reasoning: medium

## Overall Metrics
- Precision: 36.4% (24/66)
- Recall: 23.8% (24/101)
- F1: 28.7%
- Over-detections (partial): 2
- Under-detections (partial): 8

## Per-Language Metrics

### DE
- Precision: 50.0% (1/2)
- Recall: 16.7% (1/6)
- F1: 25.0%
- Sentences: 15

### ES
- Precision: 25.0% (2/8)
- Recall: 18.2% (2/11)
- F1: 21.1%
- Sentences: 29

### FR
- Precision: 46.2% (12/26)
- Recall: 36.4% (12/33)
- F1: 40.7%
- Sentences: 30

### IT
- Precision: 29.4% (5/17)
- Recall: 20.8% (5/24)
- F1: 24.4%
- Sentences: 29

### NL
- Precision: 30.8% (4/13)
- Recall: 14.8% (4/27)
- F1: 20.0%
- Sentences: 30

## Detailed Log

### nl-co-001 (nl)
Source: “Dan mot je je beurt afwachten,” zei de moeder.
Translation: "Then you must wait for your turn," said the mother.
Source tokens: Dan mot je je beurt afwachten zei de moeder
Translation tokens: Then you must wait for your turn said the mother
Gold: (none)
English detected: (none)

### nl-co-002 (nl)
Source: “Wel neen!” zei de heer Witse.
Translation: "Oh no!" said Mr. Witse.
Source tokens: Wel neen zei de heer Witse
Translation tokens: Oh no said Mr Witse
Gold (source indices):
  [0,1] Wel neen (idiom: emphatic refusal: 'well no!')
English detected: (none)
Missed:
  [0,1] Wel neen (idiom: emphatic refusal: 'well no!')

### nl-co-003 (nl)
Source: “Zie je der hier nogal?” vraagt hij verder.
Translation: "Do you see that here quite a bit?" he asks further.
Source tokens: Zie je der hier nogal vraagt hij verder
Translation tokens: Do you see that here quite a bit he asks further
Gold: (none)
English detected:
  EN [5,6,7] quite a bit (collocation: a lot)
  → SRC [4] — MISS

### nl-oo-001 (nl)
Source: Met een vlammetje hoop ter grootte van een glimworm liep Michiel naar huis. Daar zat zijn moeder op een keukenstoel niks te doen. De commandant had haar niet te woord willen staan.
Translation: With a spark of hope the size of a firefly, Michiel walked home.
Source tokens: Met een vlammetje hoop ter grootte van een glimworm liep Michiel naar huis Daar zat zijn moeder op een keukenstoel niks te doen De commandant had haar niet te woord willen staan
Translation tokens: With a spark of hope the size of a firefly Michiel walked home
Gold (source indices):
  [4,5,6] ter grootte van (phrasal_construction: the size of)
  [28,29,30,31] te woord...staan (idiom: to speak to someone (te woord staan))
English detected: (none)
Missed:
  [4,5,6] ter grootte van (phrasal_construction: the size of)
  [28,29,30,31] te woord...staan (idiom: to speak to someone (te woord staan))

### nl-oo-003 (nl)
Source: 'Erica heeft niks verraden. Ze is er trouwens pas later bijgekomen.'
Translation: 'Erica didn't reveal anything. She didn't join in until later, anyway.'
Source tokens: Erica heeft niks verraden Ze is er trouwens pas later bijgekomen
Translation tokens: Erica didn't reveal anything She didn't join in until later anyway
Gold: (none)
English detected:
  EN [6,7] join in (idiom: participate)
  → SRC [10] — MISS

### nl-oo-005 (nl)
Source: 'Weet je dan geeneens dat ze Bertus gisteren weggehaald hebben?'
Translation: 'Don't you even know they took Bertus away yesterday?'
Source tokens: Weet je dan geeneens dat ze Bertus gisteren weggehaald hebben
Translation tokens: Don't you even know they took Bertus away yesterday
Gold: (none)
English detected: (none)

### nl-oo-006 (nl)
Source: De commandant begon, al zijn bewondering voor de adel ten spijt, uit zijn humeur te raken.
Translation: The commander began, despite his admiration for the nobility, to lose his temper.
Source tokens: De commandant begon al zijn bewondering voor de adel ten spijt uit zijn humeur te raken
Translation tokens: The commander began despite his admiration for the nobility to lose his temper
Gold (source indices):
  [9,10] ten spijt (phrasal_construction: in spite of)
  [11,12,13,14,15] uit zijn humeur te raken (idiom: to lose one's temper)
English detected:
  EN [10,11,12] lose his temper (idiom: become angry)
  → SRC [10,12,13] — MISS
Missed:
  [9,10] ten spijt (phrasal_construction: in spite of)
  [11,12,13,14,15] uit zijn humeur te raken (idiom: to lose one's temper)

### nl-oo-013 (nl)
Source: Erica ging op een omgekeerde, verroeste emmer zitten. Michiel bleef heen en weer lopen.
Translation: Erica sat down on an upside-down, rusty bucket.
Source tokens: Erica ging op een omgekeerde verroeste emmer zitten Michiel bleef heen en weer lopen
Translation tokens: Erica sat down on an upside-down rusty bucket
Gold (source indices):
  [10,11,12] heen en weer (collocation: back and forth)
English detected: (none)
Missed:
  [10,11,12] heen en weer (collocation: back and forth)

### nl-oo-016 (nl)
Source: Hij haalt de vier stukken brief uit wat er over is van de enveloppe, strijkt ze glad en past ze aan elkaar. Dit staat er:
Translation: He takes the four pieces of the letter out of what's left of the envelope, smooths them out, and fits them together.
Source tokens: Hij haalt de vier stukken brief uit wat er over is van de enveloppe strijkt ze glad en past ze aan elkaar Dit staat er
Translation tokens: He takes the four pieces of the letter out of what's left of the envelope smooths them out and fits them together
Gold (source indices):
  [7,8,9,10] wat er over is (idiom: what is left)
  [20,21] aan elkaar (collocation: together)
English detected: (none)
Missed:
  [7,8,9,10] wat er over is (idiom: what is left)
  [20,21] aan elkaar (collocation: together)

### nl-oo-023 (nl)
Source: 'Ik heb maar vijf minuten werk hier,' zei Schafter. 'Als je even wacht, rijd ik met je terug.'
Translation: 'I've only got five minutes of work here,' said Schafter.
Source tokens: Ik heb maar vijf minuten werk hier zei Schafter Als je even wacht rijd ik met je terug
Translation tokens: I've only got five minutes of work here said Schafter
Gold: (none)
English detected: (none)

### nl-oo-030 (nl)
Source: Zo waren ze naar de Vlank gemarcheerd. Onderweg hadden ze geen kans gekregen om ervandoor te gaan, omdat een van de bewakers steeds op hen lette. Misschien vermoedde hij iets. Daarom moesten ze met hun ontvluchtingspoging wachten tot ze in het kamp waren. Voorlopig was het gelukt. Voor hoe lang?
Translation: They had marched to the Vlank like this.
Source tokens: Zo waren ze naar de Vlank gemarcheerd Onderweg hadden ze geen kans gekregen om ervandoor te gaan omdat een van de bewakers steeds op hen lette Misschien vermoedde hij iets Daarom moesten ze met hun ontvluchtingspoging wachten tot ze in het kamp waren Voorlopig was het gelukt Voor hoe lang
Translation tokens: They had marched to the Vlank like this
Gold (source indices):
  [14,15,16] ervandoor te gaan (idiom: to run away/escape (ervandoor gaan))
English detected: (none)
Missed:
  [14,15,16] ervandoor te gaan (idiom: to run away/escape (ervandoor gaan))

### nl-oo-032 (nl)
Source: 'Hij zou je misschien niet geloven. Ik zal proberen het briefje zo te schrijven dat iemand die mij niet kent er niks wijzer van wordt.'
Translation: 'He might not believe you. I'll try to write the note in such a way that someone who doesn't know me won't be any wiser.'
Source tokens: Hij zou je misschien niet geloven Ik zal proberen het briefje zo te schrijven dat iemand die mij niet kent er niks wijzer van wordt
Translation tokens: He might not believe you I'll try to write the note in such a way that someone who doesn't know me won't be any wiser
Gold (source indices):
  [20,21,22,23,24] er niks wijzer van wordt (idiom: to be none the wiser)
English detected: (none)
Missed:
  [20,21,22,23,24] er niks wijzer van wordt (idiom: to be none the wiser)

### nl-oo-036 (nl)
Source: 'Hij probeerde te ontsnappen,' legde Michiel uit.
Translation: 'He tried to escape,' Michiel explained.
Source tokens: Hij probeerde te ontsnappen legde Michiel uit
Translation tokens: He tried to escape Michiel explained
Gold: (none)
English detected: (none)

### nl-oo-037 (nl)
Source: 'Ben van Hierden. Mijn zogenaamde oom. Al sinds jaar en dag een dikke vriend van mijn ouders. Ik zal hem mijn leven lang niet meer met oom aanspreken.'
Translation: 'Ben van Hierden. My so-called uncle. A close friend of my parents' for years on end. I will never address him as uncle again for the rest of my life.'
Source tokens: Ben van Hierden Mijn zogenaamde oom Al sinds jaar en dag een dikke vriend van mijn ouders Ik zal hem mijn leven lang niet meer met oom aanspreken
Translation tokens: Ben van Hierden My so-called uncle A close friend of my parents for years on end I will never address him as uncle again for the rest of my life
Gold (source indices):
  [6,7,8,9,10] Al sinds jaar en dag (idiom: for a very long time)
  [20,21,22] mijn leven lang (collocation: for one's whole life)
English detected:
  EN [12,13] for years (collocation: for a long time)
  → SRC [6,7,8] — MISS
  EN [14,15] on end (collocation: continuously)
  → SRC [9,10] — MISS
  EN [24,25,26,27,28,29] for the rest of my life (idiom: for the remainder of one's life)
  → SRC [20,21,22] — MATCH
Missed:
  [6,7,8,9,10] Al sinds jaar en dag (idiom: for a very long time)

### nl-oo-045 (nl)
Source: 'Mijn vader heeft nu eenmaal altijd het laatste woord,' zei hij.
Translation: 'My father always has the last word,' he said.
Source tokens: Mijn vader heeft nu eenmaal altijd het laatste woord zei hij
Translation tokens: My father always has the last word he said
Gold (source indices):
  [3,4] nu eenmaal (idiom: just the way things are; inevitably)
  [6,7,8] het laatste woord (collocation: the last word / the final say)
English detected:
  EN [4,5,6] the last word (idiom: final say/authority)
  → SRC [6,7,8] — MATCH
Missed:
  [3,4] nu eenmaal (idiom: just the way things are; inevitably)

### nl-oo-047 (nl)
Source: Michiel liet de knijpkat rusten en lichtte het verduisteringsgordijn op. Een inktzwart gat.
Translation: Michiel left the cat alone and lifted the blackout curtain.
Source tokens: Michiel liet de knijpkat rusten en lichtte het verduisteringsgordijn op Een inktzwart gat
Translation tokens: Michiel left the cat alone and lifted the blackout curtain
Gold: (none)
English detected: (none)

### nl-oo-049 (nl)
Source: 'Da's beter dan helder. We kunnen geen vorst gebruiken, ook al heb je twee dekens meegebracht. Houden we het zo?'
Translation: 'That's better than nothing.
Source tokens: Da's beter dan helder We kunnen geen vorst gebruiken ook al heb je twee dekens meegebracht Houden we het zo
Translation tokens: That's better than nothing
Gold (source indices):
  [9,10] ook al (phrasal_construction: even though)
English detected:
  EN [1,2,3] better than nothing (idiom: something is preferable to having none)
  → SRC [1,2,6] — MISS
Missed:
  [9,10] ook al (phrasal_construction: even though)

### nl-oo-050 (nl)
Source: 'Donnerwetter,' vloekte de officier. Achter de balustrade van een balkon had hij een glimp gezien van de barones met een geweer. 'Dit kost u het leven,' brulde hij naar boven.
Translation: 'Thunderweather,' the officer cursed.
Source tokens: Donnerwetter vloekte de officier Achter de balustrade van een balkon had hij een glimp gezien van de barones met een geweer Dit kost u het leven brulde hij naar boven
Translation tokens: Thunderweather the officer cursed
Gold (source indices):
  [21,22,23,24,25] Dit kost u het leven (idiom: this will cost you your life)
English detected: (none)
Missed:
  [21,22,23,24,25] Dit kost u het leven (idiom: this will cost you your life)

### nl-hd-002 (nl)
Source: De rector keek mij aan. Ik zag iets in zijn blik wat ik er nog niet eerder in had gezien: iets neutraals, of eerder iets nietszeggends, iets wat net zo nietszeggend was als zijn visgraatpak. Tegelijkertijd leunde hij weer achterover, maar verder dan de eerste keer.
Translation: The rector looked at me.
Source tokens: De rector keek mij aan Ik zag iets in zijn blik wat ik er nog niet eerder in had gezien iets neutraals of eerder iets nietszeggends iets wat net zo nietszeggend was als zijn visgraatpak Tegelijkertijd leunde hij weer achterover maar verder dan de eerste keer
Translation tokens: The rector looked at me
Gold (source indices):
  [28,29,32] net zo...als (phrasal_construction: just as...as)
English detected: (none)
Missed:
  [28,29,32] net zo...als (phrasal_construction: just as...as)

### nl-hd-003 (nl)
Source: 'Waarom komt Michel nooit bij zijn moeder op bezoek? Hoe lang ligt Claire er nu al? Dat is toch niet normaal, een zoon die zijn moeder niet zou willen zien.'
Translation: 'Why does Michel never visit his mother?
Source tokens: Waarom komt Michel nooit bij zijn moeder op bezoek Hoe lang ligt Claire er nu al Dat is toch niet normaal een zoon die zijn moeder niet zou willen zien
Translation tokens: Why does Michel never visit his mother
Gold (source indices):
  [7,8] op bezoek (collocation: on a visit; visiting)
English detected: (none)
Missed:
  [7,8] op bezoek (collocation: on a visit; visiting)

### nl-hd-007 (nl)
Source: 'Ik heb het ook meegemaakt. Toen ik zelf nog voor de klas stond. Het is een heel akelig gevoel. Het slaat het fundament weg onder alles. Onder alles waar je in geloofde. Is dat een beetje wat je nu doormaakt, Paul? Geloof je er nog wel in?'
Translation: I've also experienced it.
Source tokens: Ik heb het ook meegemaakt Toen ik zelf nog voor de klas stond Het is een heel akelig gevoel Het slaat het fundament weg onder alles Onder alles waar je in geloofde Is dat een beetje wat je nu doormaakt Paul Geloof je er nog wel in
Translation tokens: I've also experienced it
Gold (source indices):
  [9,10,11,12] voor de klas stond (collocation: to stand in front of the class (be a teacher))
English detected: (none)
Missed:
  [9,10,11,12] voor de klas stond (collocation: to stand in front of the class (be a teacher))

### nl-hd-009 (nl)
Source: 'Ik weet niet,' zei ze, 'maar ik heb de laatste tijd de indruk dat Michel raar doet. Of niet raar, maar anders dan normaal. Afstandelijk. Vind jij dat ook?'
Translation: 'I don't know,' she said, 'but I've had the impression lately that Michel is acting strange.
Source tokens: Ik weet niet zei ze maar ik heb de laatste tijd de indruk dat Michel raar doet Of niet raar maar anders dan normaal Afstandelijk Vind jij dat ook
Translation tokens: 'I don't know she said but I've had the impression lately that Michel is acting strange
Gold (source indices):
  [8,9,10] de laatste tijd (collocation: lately)
  [21,22,23] anders dan normaal (collocation: different from normal; unusual)
English detected:
  EN [7,8,9] had the impression (collocation: thought/feeling)
  → SRC [8,11,12] — MISS
Missed:
  [8,9,10] de laatste tijd (collocation: lately)
  [21,22,23] anders dan normaal (collocation: different from normal; unusual)

### nl-hd-011 (nl)
Source: Michel keek me ernstig aan; ik had mijn woorden voorzichtig gekozen, omdat ik hem niet nogmaals aan het huilen wilde brengen. Maar zijn ogen waren al bijna droog, hij luisterde aandachtig en knikte toen langzaam met zijn hoofd.
Translation: Michel looked at me seriously; I had chosen my words carefully, because I didn't want to make him cry again.
Source tokens: Michel keek me ernstig aan ik had mijn woorden voorzichtig gekozen omdat ik hem niet nogmaals aan het huilen wilde brengen Maar zijn ogen waren al bijna droog hij luisterde aandachtig en knikte toen langzaam met zijn hoofd
Translation tokens: Michel looked at me seriously I had chosen my words carefully because I didn't want to make him cry again
Gold (source indices):
  [16,17,18] aan het huilen (phrasal_construction: crying (progressive: aan het + infinitive))
English detected: (none)
Missed:
  [16,17,18] aan het huilen (phrasal_construction: crying (progressive: aan het + infinitive))

### nl-hd-015 (nl)
Source: 'Pas veel later verschenen de eerste onaangepaste negers in speelfilms,' zei Claire. 'Negers met baseballpetjes en patserige auto's: gewelddadige negers uit de slechtere buurten. Maar ze waren wel zichzelf. Ze waren in elk geval geen slap aftreksel van de blanken meer.'
Translation: 'It wasn't until much later that the first unadapted blacks appeared in movies,' said Claire.
Source tokens: Pas veel later verschenen de eerste onaangepaste negers in speelfilms zei Claire Negers met baseballpetjes en patserige auto s gewelddadige negers uit de slechtere buurten Maar ze waren wel zichzelf Ze waren in elk geval geen slap aftreksel van de blanken meer
Translation tokens: It wasn't until much later that the first unadapted blacks appeared in movies said Claire
Gold (source indices):
  [32,33,34] in elk geval (idiom: in any case)
English detected:
  EN [0,1,2,3,4,5] It wasn't until much later that (idiom: indicates the point in time when something happened)
  → SRC [0,1,2] — MISS
Missed:
  [32,33,34] in elk geval (idiom: in any case)

### nl-hd-016 (nl)
Source: 'O, dat is interessant,' zei Claire. 'Je houdt nog opties open. Ik dacht dat het voor jou allemaal al vaststond. Voor ons allemaal.'
Translation: 'Oh, that's interesting,' said Claire.
Source tokens: O dat is interessant zei Claire Je houdt nog opties open Ik dacht dat het voor jou allemaal al vaststond Voor ons allemaal
Translation tokens: Oh that's interesting said Claire
Gold: (none)
English detected: (none)

### nl-hd-020 (nl)
Source: Waarschijnlijk had Serge 'Ik vind het gewoon discriminerend' willen zeggen, maar had hij dit op het nippertje ingeslikt.
Translation: Probably Serge had wanted to say 'I just think it's discriminatory', but he had swallowed this at the last minute.
Source tokens: Waarschijnlijk had Serge Ik vind het gewoon discriminerend willen zeggen maar had hij dit op het nippertje ingeslikt
Translation tokens: Probably Serge had wanted to say 'I just think it's discriminatory but he had swallowed this at the last minute
Gold (source indices):
  [14,15,16] op het nippertje (idiom: just in the nick of time; barely)
English detected:
  EN [16,17,18,19] at the last minute (idiom: at the last possible moment)
  → SRC [14,15,16] — MATCH

### nl-hd-021 (nl)
Source: 'Nee,' zei Babette. 'Dat wil zeggen…' Haar ogen zochten steun bij mijn broer. 'Ik heb haar nog wel gesproken, vanmiddag.'
Translation: 'No,' said Babette. 'That is to say…' Her eyes sought support from my brother. 'I did speak to her, this afternoon.'
Source tokens: Nee zei Babette Dat wil zeggen Haar ogen zochten steun bij mijn broer Ik heb haar nog wel gesproken vanmiddag
Translation tokens: No said Babette That is to say Her eyes sought support from my brother 'I did speak to her this afternoon
Gold (source indices):
  [3,4,5] Dat wil zeggen (idiom: that is to say)
English detected:
  EN [3,4,5,6] That is to say (idiom: in other words)
  → SRC [3,4,5] — MATCH

### nl-hd-023 (nl)
Source: Nadat hij tussen de struiken aan de overzijde uit het zicht was verdwenen, vroeg Claire: 'Hoe lang wist je het al?'
Translation: After he had disappeared from view between the bushes on the other side, Claire asked: 'How long have you known?'
Source tokens: Nadat hij tussen de struiken aan de overzijde uit het zicht was verdwenen vroeg Claire Hoe lang wist je het al
Translation tokens: After he had disappeared from view between the bushes on the other side Claire asked How long have you known
Gold (source indices):
  [8,9,10] uit het zicht (collocation: out of sight)
English detected: (none)
Missed:
  [8,9,10] uit het zicht (collocation: out of sight)

### nl-hd-025 (nl)
Source: 'Daarom wilde ik ook bij elkaar komen,' zei Serge. 'Om gezamenlijk te bespreken hoe we het gaan doen.'
Translation: 'That's why I also wanted to get together,' said Serge. 'To discuss together how we're going to do it.'
Source tokens: Daarom wilde ik ook bij elkaar komen zei Serge Om gezamenlijk te bespreken hoe we het gaan doen
Translation tokens: That's why I also wanted to get together said Serge To discuss together how we're going to do it
Gold (source indices):
  [4,5,6] bij elkaar komen (collocation: to come together; to meet)
English detected:
  EN [6,7] get together (idiom: meet or assemble)
  → SRC [5,6] — MISS
Missed:
  [4,5,6] bij elkaar komen (collocation: to come together; to meet)

### de-004 (de)
Source: »Sie hat tausendmal recht,« sagte der Vater für sich. Die Mutter, die noch immer nicht genug Atem finden konnte, fing mit einem irrsinnigen Ausdruck der Augen dumpf in die vorgehaltene Hand zu husten an.
Translation: "She's absolutely right," the father said to himself.
Source tokens: Sie hat tausendmal recht sagte der Vater für sich Die Mutter die noch immer nicht genug Atem finden konnte fing mit einem irrsinnigen Ausdruck der Augen dumpf in die vorgehaltene Hand zu husten an
Translation tokens: She's absolutely right the father said to himself
Gold (source indices):
  [7,8] für sich (collocation: to oneself)
  [12,13] noch immer (collocation: still)
English detected: (none)
Missed:
  [7,8] für sich (collocation: to oneself)
  [12,13] noch immer (collocation: still)

### de-005 (de)
Source: COPYRIGHT KURT WOLFF VERLAG • LEIPZIG. 1917
Translation: COPYRIGHT KURT WOLFF PUBLISHING HOUSE • LEIPZIG. 1917
Source tokens: COPYRIGHT KURT WOLFF VERLAG LEIPZIG 1917
Translation tokens: COPYRIGHT KURT WOLFF PUBLISHING HOUSE LEIPZIG 1917
Gold: (none)
English detected: (none)

### de-008 (de)
Source: Title: Die Verwandlung
Translation: The Transformation
Source tokens: Title Die Verwandlung
Translation tokens: The Transformation
Gold: (none)
English detected: (none)

### de-011 (de)
Source: »Wenn er uns verstünde,« sagte der Vater halb fragend; die Schwester schüttelte aus dem Weinen heraus heftig die Hand zum Zeichen, daß daran nicht zu denken sei.
Translation: "If he understood us," the father said, half questioning; the sister shook her hand vigorously out of crying as a sign that it was not to be thought of.
Source tokens: Wenn er uns verstünde sagte der Vater halb fragend die Schwester schüttelte aus dem Weinen heraus heftig die Hand zum Zeichen daß daran nicht zu denken sei
Translation tokens: If he understood us the father said half questioning the sister shook her hand vigorously out of crying as a sign that it was not to be thought of
Gold (source indices):
  [19,20] zum Zeichen (collocation: as a sign)
English detected: (none)
Missed:
  [19,20] zum Zeichen (collocation: as a sign)

### de-012 (de)
Source: »Wenn er uns verstünde,« wiederholte der Vater und nahm durch Schließen der Augen die Überzeugung der Schwester von der Unmöglichkeit dessen in sich auf, »dann wäre vielleicht ein Übereinkommen mit ihm möglich. Aber so –«
Translation: "If he understood us," the father repeated, and by closing his eyes, he took in the sister's conviction of the impossibility of it, "then perhaps an agreement with him might be possible. But like this –"
Source tokens: Wenn er uns verstünde wiederholte der Vater und nahm durch Schließen der Augen die Überzeugung der Schwester von der Unmöglichkeit dessen in sich auf dann wäre vielleicht ein Übereinkommen mit ihm möglich Aber so
Translation tokens: If he understood us the father repeated and by closing his eyes he took in the sister's conviction of the impossibility of it then perhaps an agreement with him might be possible But like this
Gold: (none)
English detected:
  EN [13,14] took in (idiom: to understand or absorb)
  → SRC [8,21] — MISS

### de-013 (de)
Source: »Kind,« sagte der Vater mitleidig und mit auffallendem Verständnis, »was sollen wir aber tun?«
Translation: 'Child,' said the father sympathetically and with striking understanding, 'but what are we to do?'
Source tokens: Kind sagte der Vater mitleidig und mit auffallendem Verständnis was sollen wir aber tun
Translation tokens: Child said the father sympathetically and with striking understanding but what are we to do
Gold: (none)
English detected: (none)

### de-014 (de)
Source: Da öffnete sich die Tür des Schlafzimmers, und Herr Samsa erschien in seiner Livree, an einem Arm seine Frau, am anderen seine Tochter. Alle waren ein wenig verweint; Grete drückte bisweilen ihr Gesicht an den Arm des Vaters.
Translation: Then the bedroom door opened, and Mr. Samsa appeared in his livery, with his wife on one arm and his daughter on the other.
Source tokens: Da öffnete sich die Tür des Schlafzimmers und Herr Samsa erschien in seiner Livree an einem Arm seine Frau am anderen seine Tochter Alle waren ein wenig verweint Grete drückte bisweilen ihr Gesicht an den Arm des Vaters
Translation tokens: Then the bedroom door opened and Mr Samsa appeared in his livery with his wife on one arm and his daughter on the other
Gold (source indices):
  [25,26] ein wenig (collocation: a little)
English detected: (none)
Missed:
  [25,26] ein wenig (collocation: a little)

### de-015 (de)
Source: Die Schwester zuckte nur die Achseln zum Zeichen der Ratlosigkeit, die sie nun während des Weinens im Gegensatz zu ihrer früheren Sicherheit ergriffen hatte.
Translation: The sister merely shrugged her shoulders as a sign of the helplessness that had now taken hold of her while crying, in contrast to her former confidence.
Source tokens: Die Schwester zuckte nur die Achseln zum Zeichen der Ratlosigkeit die sie nun während des Weinens im Gegensatz zu ihrer früheren Sicherheit ergriffen hatte
Translation tokens: The sister merely shrugged her shoulders as a sign of the helplessness that had now taken hold of her while crying in contrast to her former confidence
Gold (source indices):
  [16,17,18] im Gegensatz zu (phrasal_construction: in contrast to)
  [2,4,5] zuckte...die Achseln (collocation: to shrug one's shoulders (die Achseln zucken))
English detected:
  EN [21,22,23] in contrast to (compound preposition: compared with)
  → SRC [16,17,18] — MATCH
Missed:
  [2,4,5] zuckte...die Achseln (collocation: to shrug one's shoulders (die Achseln zucken))

### de-001 (de)
Source: GEDRUCKT BEI DIETSCH & BRÜCKNER • WEIMAR
Translation: PRINTED BY DIETSCH & BRÜCKNER • WEIMAR
Source tokens: GEDRUCKT BEI DIETSCH BRÜCKNER WEIMAR
Translation tokens: PRINTED BY DIETSCH BRÜCKNER WEIMAR
Gold: (none)
English detected: (none)

### de-003 (de)
Source: VON FRANZ KAFKA
Translation: By Franz Kafka
Source tokens: VON FRANZ KAFKA
Translation tokens: By Franz Kafka
Gold: (none)
English detected: (none)

### de-006 (de)
Source: BÜCHEREI »DER JÜNGSTE TAG« BAND 22/23
Translation: Library "The Youngest Day" Volume 22/23
Source tokens: BÜCHEREI DER JÜNGSTE TAG BAND 22 23
Translation tokens: Library The Youngest Day Volume 22 23
Gold: (none)
English detected: (none)

### de-007 (de)
Source: KURT WOLFF VERLAG LEIPZIG
Translation: KURT WOLFF PUBLISHING LEIPZIG
Source tokens: KURT WOLFF VERLAG LEIPZIG
Translation tokens: KURT WOLFF PUBLISHING LEIPZIG
Gold: (none)
English detected: (none)

### de-010 (de)
Source: Author: Franz Kafka
Translation: Author: Franz Kafka
Source tokens: Author Franz Kafka
Translation tokens: Author Franz Kafka
Gold: (none)
English detected: (none)

### es-002 (es)
Source: —¡Yo entraré delante! (exclamó el Alcalde de monterilla). ¡Para algo soy la Autoridad!—Sígueme, 94-5 Toñuelo, y V., sená Frasquita, espérese a la puerta hasta que yo la llame.
Translation: "I'll go in first!" (exclaimed the Mayor of Monterilla). "I'm the Authority, after all!"
Source tokens: Yo entraré delante exclamó el Alcalde de monterilla Para algo soy la Autoridad Sígueme 94-5 Toñuelo y V sená Frasquita espérese a la puerta hasta que yo la llame
Translation tokens: I'll go in first exclaimed the Mayor of Monterilla I'm the Authority after all
Gold (source indices):
  [24,25] hasta que (phrasal_construction: until)
English detected:
  EN [12,13] after all (idiom: anyway; considering everything)
  → SRC [8,9] — MISS
Missed:
  [24,25] hasta que (phrasal_construction: until)

### es-005 (es)
Source: —Has pensado muy bien... (contestó el Molinero). 124-10 Pero tú, entretanto, vas a hacerme otro favor, y es dar a los pobres los colchones y ropa de nuestra cama, y ponerla toda de nuevo.—¡Yo no me acuesto donde ha sudado aquel bicho venenoso!
Translation: "You've thought that one through..." (replied the Miller).
Source tokens: Has pensado muy bien contestó el Molinero 124-10 Pero tú entretanto vas a hacerme otro favor y es dar a los pobres los colchones y ropa de nuestra cama y ponerla toda de nuevo Yo no me acuesto donde ha sudado aquel bicho venenoso
Translation tokens: You've thought that one through replied the Miller
Gold (source indices):
  [32,33] de nuevo (collocation: again; anew)
English detected: (none)
Missed:
  [32,33] de nuevo (collocation: again; anew)

### es-022 (es)
Source: morder, v. a., to bite; no se mordió la lengua, 2, 4, was not mealy-mouthed, was not abashed.
Translation: to bite; he/she/it did not bite his/her/its tongue,
Source tokens: morder v a to bite no se mordió la lengua 2 4 was not mealy-mouthed was not abashed
Translation tokens: to bite he she it did not bite his her its tongue
Gold (source indices):
  [5,6,7,8,9] no se mordió la lengua (idiom: didn't bite one's tongue; spoke freely)
English detected: (none)
Missed:
  [5,6,7,8,9] no se mordió la lengua (idiom: didn't bite one's tongue; spoke freely)

### es-026 (es)
Source: —¡No me digas más!... ¡No me digas más!...
Translation: —Don't tell me any more!... Don't tell me any more!...
Source tokens: No me digas más No me digas más
Translation tokens: Don't tell me any more Don't tell me any more
Gold: (none)
English detected:
  EN [3,4] any more (collocation: any longer)
  → SRC [3] — MISS
  EN [8,9] any more (collocation: any longer)
  → SRC [7] — MISS

### es-027 (es)
Source: —Por último: procure Usía escurrir el bulto antes del amanecer.—Ahora amanece a las seis...
Translation: —Finally: try to get out of the way, Your Honour, before dawn.
Source tokens: Por último procure Usía escurrir el bulto antes del amanecer Ahora amanece a las seis
Translation tokens: Finally try to get out of the way Your Honour before dawn
Gold (source indices):
  [0,1] Por último (collocation: finally; lastly)
  [4,5,6] escurrir el bulto (idiom: to dodge responsibility; to slip away)
English detected:
  EN [4,5,6,7] out of the way (idiom: not obstructing; removed from a path)
  → SRC [5,8] — MISS
Missed:
  [0,1] Por último (collocation: finally; lastly)
  [4,5,6] escurrir el bulto (idiom: to dodge responsibility; to slip away)

### es-030 (es)
Source: —¿Quieres que vaya yo a la ciudad (cuchicheó la navarra), y le dé aviso al Corregidor de lo que nos sucede?... 58-20
Translation: "Do you want me to go to the city (the Navarran whispered), and give the Magistrate notice of what is happening to us?"... 58-20
Source tokens: Quieres que vaya yo a la ciudad cuchicheó la navarra y le dé aviso al Corregidor de lo que nos sucede 58-20
Translation tokens: Do you want me to go to the city the Navarran whispered and give the Magistrate notice of what is happening to us 58-20
Gold (source indices):
  [12,13] dé aviso (collocation: to give notice/warning (dar aviso))
English detected:
  EN [13,14,15,16] give the Magistrate notice (collocation: formally inform the magistrate)
  → SRC [11,12,13,14,15] — MISS
Missed:
  [12,13] dé aviso (collocation: to give notice/warning (dar aviso))

### es-041 (es)
Source: debajo de, prep., under, beneath.
Translation: debajo de, prep., under, beneath.
Source tokens: debajo de prep under beneath
Translation tokens: debajo de prep under beneath
Gold (source indices):
  [0,1] debajo de (phrasal_construction: under; beneath (compound preposition))
English detected: (none)
Missed:
  [0,1] debajo de (phrasal_construction: under; beneath (compound preposition))

### es-044 (es)
Source: hasta que, conj., until.
Translation: hasta que, conj., until.
Source tokens: hasta que conj until
Translation tokens: hasta que conj until
Gold (source indices):
  [0,1] hasta que (phrasal_construction: until (compound conjunction))
English detected:
  EN [0,1] hasta que (compound conjunction: until)
  → SRC [0,1] — MATCH

### es-046 (es)
Source: Eran las dos de una tarde de Octubre.
Translation: It was two o'clock on an October afternoon.
Source tokens: Eran las dos de una tarde de Octubre
Translation tokens: It was two o'clock on an October afternoon
Gold: (none)
English detected: (none)

### es-047 (es)
Source: El loro dio en aquel momento un chillido. 34-20
Translation: The parrot let out a shriek at that moment. 34-20
Source tokens: El loro dio en aquel momento un chillido 34-20
Translation tokens: The parrot let out a shriek at that moment 34-20
Gold (source indices):
  [3,4,5] en aquel momento (collocation: at that moment)
English detected:
  EN [6,7,8] at that moment (collocation: then, immediately)
  → SRC [4,5] — MISS
Missed:
  [3,4,5] en aquel momento (collocation: at that moment)

### es-048 (es)
Source: —¡Peor que peor! ¡Serán dos niñas!... Hazme el favor de decirme sus nombres.
Translation: —Worse than worst! They'll be two girls!... Do me the favor of telling me their names.
Source tokens: Peor que peor Serán dos niñas Hazme el favor de decirme sus nombres
Translation tokens: Worse than worst They'll be two girls Do me the favor of telling me their names
Gold (source indices):
  [0,1,2] Peor que peor (idiom: worse and worse; from bad to worse)
  [6,7,8,9] Hazme el favor de (idiom: do me the favor of; please)
English detected:
  EN [7,8,9,10,11] Do me the favor of (idiom: polite request)
  → SRC [6,7,8,9] — MATCH
Missed:
  [0,1,2] Peor que peor (idiom: worse and worse; from bad to worse)

### es-001 (es)
Source: aconsejar, v. a., to counsel, to advise.
Translation: aconsejar, v. a., to counsel, to advise.
Source tokens: aconsejar v a to counsel to advise
Translation tokens: aconsejar v a to counsel to advise
Gold: (none)
English detected: (none)

### es-006 (es)
Source: baile, m., dance.
Translation: baile, m., dance.
Source tokens: baile m dance
Translation tokens: baile m dance
Gold: (none)
English detected: (none)

### es-008 (es)
Source: pecado, m., sin.
Translation: sin, m., sin
Source tokens: pecado m sin
Translation tokens: sin m sin
Gold: (none)
English detected: (none)

### es-009 (es)
Source: vulgar, adj., common.
Translation: vulgar, adj., common.
Source tokens: vulgar adj common
Translation tokens: vulgar adj common
Gold: (none)
English detected: (none)

### es-010 (es)
Source: ronda, f., round, patrol, 51, 11.
Translation: round (feminine), round, patrol, 51, 11.
Source tokens: ronda f round patrol 51 11
Translation tokens: round feminine round patrol 51 11
Gold: (none)
English detected: (none)

### es-011 (es)
Source: consejo, m., counsel, advice.
Translation: advice, counsel (masculine noun)
Source tokens: consejo m counsel advice
Translation tokens: advice counsel masculine noun
Gold: (none)
English detected: (none)

### es-015 (es)
Source: Francia, f., France.
Translation: France, f., France.
Source tokens: Francia f France
Translation tokens: France f France
Gold: (none)
English detected: (none)

### es-019 (es)
Source: Cleveland, December, 1906.
Translation: Cleveland, December, 1906.
Source tokens: Cleveland December 1906
Translation tokens: Cleveland December 1906
Gold: (none)
English detected: (none)

### es-028 (es)
Source: cuarenta, adj. num., forty.
Translation: cuarenta, adj. num., forty
Source tokens: cuarenta adj num forty
Translation tokens: cuarenta adj num forty
Gold: (none)
English detected: (none)

### es-034 (es)
Source: texto, m., text.
Translation: text, masculine noun, text.
Source tokens: texto m text
Translation tokens: text masculine noun text
Gold: (none)
English detected: (none)

### es-036 (es)
Source: realismo, m., realism.
Translation: realismo, m., realism.
Source tokens: realismo m realism
Translation tokens: realismo m realism
Gold: (none)
English detected: (none)

### es-038 (es)
Source: montaña, f., mountain.
Translation: mountain, f., mountain.
Source tokens: montaña f mountain
Translation tokens: mountain f mountain
Gold: (none)
English detected: (none)

### es-040 (es)
Source: muerto, ta, adj., dead.
Translation: muerto, ta, adj., dead.
Source tokens: muerto ta adj dead
Translation tokens: muerto ta adj dead
Gold: (none)
English detected: (none)

### es-043 (es)
Source: tabaco, m., tobacco.
Translation: tabaco, m., tobacco.
Source tokens: tabaco m tobacco
Translation tokens: tabaco m tobacco
Gold: (none)
English detected: (none)

### it-002 (it)
Source: «Sì, bravo; dello stufato.»
Translation: "Yes, well done; about the stew."
Source tokens: Sì bravo dello stufato
Translation tokens: Yes well done about the stew
Gold: (none)
English detected:
  EN [1,2] well done (idiom: expressing praise or indicating something is thoroughly cooked)
  → SRC [1] — MISS

### it-003 (it)
Source: —Prepotenti! birboni!—pensò Renzo:—questi non sono i superiori. «Via,» disse poi, nascondendo a stento l'agitazione crescente, «via, ditemi chi è.»
Translation: "Bullies! Scoundrels!" Renzo thought: "These are not our superiors."
Source tokens: Prepotenti birboni pensò Renzo questi non sono i superiori Via disse poi nascondendo a stento l'agitazione crescente via ditemi chi è
Translation tokens: Bullies Scoundrels Renzo thought These are not our superiors
Gold (source indices):
  [13,14] a stento (collocation: barely; with difficulty)
English detected: (none)
Missed:
  [13,14] a stento (collocation: barely; with difficulty)

### it-004 (it)
Source: «Ho odiato anch'io: io, che t'ho ripreso per un pensiero, per una parola, l'uomo ch'io odiavo cordialmente, che odiavo da gran tempo, io l'ho ucciso.»
Translation: 'I hated too: I, who scolded you for a thought, for a word, the man I cordially hated, whom I had hated for a long time, I killed him.'
Source tokens: Ho odiato anch'io io che t'ho ripreso per un pensiero per una parola l'uomo ch'io odiavo cordialmente che odiavo da gran tempo io l'ho ucciso
Translation tokens: 'I hated too I who scolded you for a thought for a word the man I cordially hated whom I had hated for a long time I killed him
Gold (source indices):
  [19,20,21] da gran tempo (collocation: for a long time)
English detected:
  EN [22,23,24,25] for a long time (collocation: over an extended period)
  → SRC [19,20,21] — MATCH

### it-006 (it)
Source: «A rivederci, Lucia...! e anche lei, dunque, quella buona signora,» disse Renzo, non trovando parole che significassero quello che sentiva.
Translation: "Farewell, Lucia...! and she too, then, that good lady," said Renzo, not finding words that meant what he felt.
Source tokens: A rivederci Lucia e anche lei dunque quella buona signora disse Renzo non trovando parole che significassero quello che sentiva
Translation tokens: Farewell Lucia and she too then that good lady said Renzo not finding words that meant what he felt
Gold (source indices):
  [0,1] A rivederci (idiom: goodbye)
English detected: (none)
Missed:
  [0,1] A rivederci (idiom: goodbye)

### it-008 (it)
Source: «Scappano, eh? il signor curato e la compagnia,» disse il sarto.
Translation: "They're running away, eh? Mr. Curate and the company," said the tailor.
Source tokens: Scappano eh il signor curato e la compagnia disse il sarto
Translation tokens: They're running away eh Mr Curate and the company said the tailor
Gold: (none)
English detected: (none)

### it-009 (it)
Source: «Cosa pensate di fare?»
Translation: 'What do you think you're doing?'
Source tokens: Cosa pensate di fare
Translation tokens: What do you think you're doing
Gold: (none)
English detected: (none)

### it-010 (it)
Source: «Se vai domani, vengo anch'io,» disse un terzo; poi un altro, poi un altro.
Translation: "If you're going tomorrow, I'm coming too," said a third; then another, then another.
Source tokens: Se vai domani vengo anch'io disse un terzo poi un altro poi un altro
Translation tokens: If you're going tomorrow I'm coming too said a third then another then another
Gold: (none)
English detected: (none)

### it-013 (it)
Source: «Per sua bontà.»
Translation: 'Out of his goodness.'
Source tokens: Per sua bontà
Translation tokens: Out of his goodness
Gold (source indices):
  [0,1,2] Per sua bontà (idiom: out of his/her kindness; please (polite formula))
English detected:
  EN [0,1,2,3] out of his goodness (idiom: because of his kindness)
  → SRC [0,1,2] — MATCH

### it-014 (it)
Source: «Sarà,» disse il cugino: «ma il padre.... come si chiama il padre?»
Translation: "It will be," his cousin said: "but the father.... what's the father's name?"
Source tokens: Sarà disse il cugino ma il padre come si chiama il padre
Translation tokens: It will be his cousin said but the father what's the father's name
Gold (source indices):
  [7,8,9] come si chiama (idiom: what is (someone's) name)
English detected: (none)
Missed:
  [7,8,9] come si chiama (idiom: what is (someone's) name)

### it-015 (it)
Source: «Che volete, bravo giovine?»
Translation: 'What do you want, fine young man?'
Source tokens: Che volete bravo giovine
Translation tokens: What do you want fine young man
Gold: (none)
English detected: (none)

### it-016 (it)
Source: «Dico che costui è un appaltatore di delitti, un disperato, che tiene corrispondenza co' disperati più furiosi, e che può esser mandato....»
Translation: 'I say that this man is a contractor of crimes, a desperate man, who corresponds with the most furious desperados, and who can be sent....'
Source tokens: Dico che costui è un appaltatore di delitti un disperato che tiene corrispondenza co disperati più furiosi e che può esser mandato
Translation tokens: 'I say that this man is a contractor of crimes a desperate man who corresponds with the most furious desperados and who can be sent
Gold (source indices):
  [11,12] tiene corrispondenza (collocation: to keep correspondence (tenere corrispondenza))
English detected: (none)
Missed:
  [11,12] tiene corrispondenza (collocation: to keep correspondence (tenere corrispondenza))

### it-017 (it)
Source: «Dio sa quant'è che non avete mangiato!»
Translation: 'God knows how long it's been since you've eaten!'
Source tokens: Dio sa quant'è che non avete mangiato
Translation tokens: God knows how long it's been since you've eaten
Gold (source indices):
  [0,1] Dio sa (idiom: God knows)
English detected:
  EN [0,1] God knows (idiom: expresses that something is unknown or beyond knowledge)
  → SRC [0,1] — MATCH

### it-018 (it)
Source: «Tornate pure a casa; e abbiate giudizio,» riprese il notaio.
Translation: "You can go back home; and use your judgment," the notary resumed.
Source tokens: Tornate pure a casa e abbiate giudizio riprese il notaio
Translation tokens: You can go back home and use your judgment the notary resumed
Gold (source indices):
  [5,6] abbiate giudizio (idiom: be sensible; use good judgment)
English detected: (none)
Missed:
  [5,6] abbiate giudizio (idiom: be sensible; use good judgment)

### it-020 (it)
Source: «Or bene,» gli disse il bravo, all'orecchio, ma in tono solenne di comando, «questo matrimonio non s'ha da fare, nè domani, nè mai.»
Translation: "Well, then," the bravo told him, in his ear, but in a solemn tone of command, "this marriage is not to be, neither tomorrow, nor ever."
Source tokens: Or bene gli disse il bravo all'orecchio ma in tono solenne di comando questo matrimonio non s'ha da fare nè domani nè mai
Translation tokens: Well then the bravo told him in his ear but in a solemn tone of command this marriage is not to be neither tomorrow nor ever
Gold (source indices):
  [0,1] Or bene (idiom: well then)
  [15,16,17,18] non s'ha da fare (idiom: must not be done; is not to happen)
  [19,21] nè...nè (phrasal_construction: neither...nor)
English detected:
  EN [0,1] Well then (idiom: indicating a conclusion or transition)
  → SRC [0,1] — MATCH
Missed:
  [15,16,17,18] non s'ha da fare (idiom: must not be done; is not to happen)
  [19,21] nè...nè (phrasal_construction: neither...nor)

### it-021 (it)
Source: «Tu vedi laggiù quella carrozza!» le disse il signore.
Translation: "You see that carriage down there!" the gentleman told her.
Source tokens: Tu vedi laggiù quella carrozza le disse il signore
Translation tokens: You see that carriage down there the gentleman told her
Gold: (none)
English detected: (none)

### it-022 (it)
Source: «Sì, che lo credo.»
Translation: "Yes, I believe it."
Source tokens: Sì che lo credo
Translation tokens: Yes I believe it
Gold: (none)
English detected: (none)

### it-023 (it)
Source: «Un po' di luogo,» aggiungeva subito: «vengo per condurlo in prigione, per dargli il giusto gastigo che si merita:» e soggiungeva sottovoce «si es culpable.» Chinandosi poi innanzi verso il cocchiere, gli diceva in fretta: «adelante, Pedro, si puedes.»
Translation: "A bit of room," he added immediately: "I've come to take him to prison, to give him the punishment he deserves:" and he added under his breath "if he is guilty."
Source tokens: Un po di luogo aggiungeva subito vengo per condurlo in prigione per dargli il giusto gastigo che si merita e soggiungeva sottovoce si es culpable Chinandosi poi innanzi verso il cocchiere gli diceva in fretta adelante Pedro si puedes
Translation tokens: A bit of room he added immediately I've come to take him to prison to give him the punishment he deserves and he added under his breath if he is guilty
Gold (source indices):
  [0,1,2] Un po' di (collocation: a little of (un po' di))
  [33,34] in fretta (collocation: quickly; in a hurry)
English detected:
  EN [24,25,26] under his breath (idiom: spoken quietly, not meant to be heard)
  → SRC [21] — MISS
Missed:
  [0,1,2] Un po' di (collocation: a little of (un po' di))
  [33,34] in fretta (collocation: quickly; in a hurry)

### it-025 (it)
Source: Lucia diventò rossa, e abbassò la testa.
Translation: Lucia turned red, and lowered her head.
Source tokens: Lucia diventò rossa e abbassò la testa
Translation tokens: Lucia turned red and lowered her head
Gold (source indices):
  [4,5,6] abbassò la testa (collocation: lowered her head (abbassare la testa))
English detected:
  EN [1,2] turned red (idiom: become embarrassed/blush)
  → SRC [1,2] — MISS
Missed:
  [4,5,6] abbassò la testa (collocation: lowered her head (abbassare la testa))

### it-011 (it)
Source: «Viene a liberarvi; non è più quello; è diventato buono: sentite che vi chiede perdono?» diceva la buona donna all'orecchio di Lucia.
Translation: "He's come to set you free; he's not the same anymore; he's become good: can you hear him asking for forgiveness?" the kind woman said into Lucia's ear.
Source tokens: Viene a liberarvi non è più quello è diventato buono sentite che vi chiede perdono diceva la buona donna all'orecchio di Lucia
Translation tokens: He's come to set you free he's not the same anymore he's become good can you hear him asking for forgiveness the kind woman said into Lucia's ear
Gold (source indices):
  [3,4,5] non è più (collocation: is no longer)
  [13,14] chiede perdono (collocation: to ask for forgiveness (chiedere perdono))
English detected:
  EN [3,4,5] set you free (idiom: to release or liberate someone)
  → SRC [2] — MISS
  EN [7,8,9,10] not the same anymore (idiom: has changed; is different now)
  → SRC [3,5,6] — MISS
Missed:
  [3,4,5] non è più (collocation: is no longer)
  [13,14] chiede perdono (collocation: to ask for forgiveness (chiedere perdono))

### it-012 (it)
Source: «E credete che ci si possa andare per queste belle viottole, senza prender la strada maestra? dove c'è una polvere, una polvere! Tanto tempo che non piove!»
Translation: "And do you think you can go along these beautiful little roads without taking the main road? where there's dust, so much dust! It's been such a long time since it last rained!"
Source tokens: E credete che ci si possa andare per queste belle viottole senza prender la strada maestra dove c'è una polvere una polvere Tanto tempo che non piove
Translation tokens: And do you think you can go along these beautiful little roads without taking the main road where there's dust so much dust It's been such a long time since it last rained
Gold (source indices):
  [13,14,15] la strada maestra (collocation: the main road)
English detected:
  EN [25,26,27,28] such a long time (collocation: a great length of time)
  → SRC [18] — MISS
Missed:
  [13,14,15] la strada maestra (collocation: the main road)

### it-019 (it)
Source: «Ebbene; prometti che non affronterai, che non provocherai nessuno, che ti lascerai guidar da me.»
Translation: "Well; promise that you won't confront, that you won't provoke anyone, that you'll let me guide you."
Source tokens: Ebbene prometti che non affronterai che non provocherai nessuno che ti lascerai guidar da me
Translation tokens: Well promise that you won't confront that you won't provoke anyone that you'll let me guide you
Gold (source indices):
  [11,12,13,14] lascerai guidar da me (phrasal_construction: to let oneself be guided by (lasciarsi guidare da))
English detected: (none)
Missed:
  [11,12,13,14] lascerai guidar da me (phrasal_construction: to let oneself be guided by (lasciarsi guidare da))

### fr-001 (fr)
Source: —Nous verrons bien, répondit Fix.
Translation: "We'll see," replied Fix.
Source tokens: Nous verrons bien répondit Fix
Translation tokens: We'll see replied Fix
Gold: (none)
English detected:
  EN [0,1] We'll see (idiom: let's wait and see)
  → SRC [0,1] — MISS

### fr-002 (fr)
Source: Et ayant rencontré Fix, il ne put s'empêcher de le mettre au courant de la situation.
Translation: And having met Fix, he couldn't help but bring him up to date on the situation.
Source tokens: Et ayant rencontré Fix il ne put s'empêcher de le mettre au courant de la situation
Translation tokens: And having met Fix he couldn't help but bring him up to date on the situation
Gold (source indices):
  [10,11,12] mettre au courant (idiom: to inform; to bring up to date)
English detected:
  EN [5,6,7] couldn't help but (idiom: unable to refrain)
  → SRC [5,6,7] — MISS
  EN [8,9,10,11,12] bring him up to date (idiom: inform / update)
  → SRC [9,10,11,12] — MISS
Missed:
  [10,11,12] mettre au courant (idiom: to inform; to bring up to date)

### fr-003 (fr)
Source: «Ah! mon maître! mon maître!
Translation: "Ah! my master! my master!
Source tokens: Ah mon maître mon maître
Translation tokens: Ah my master my master
Gold: (none)
English detected: (none)

### fr-007 (fr)
Source: «Est-ce que vraiment vous vous battriez pour lui?
Translation: 'Would you really fight for him?'
Source tokens: Est-ce que vraiment vous vous battriez pour lui
Translation tokens: Would you really fight for him
Gold (source indices):
  [0,1] Est-ce que (phrasal_construction: question marker (introduces a yes/no question))
English detected: (none)
Missed:
  [0,1] Est-ce que (phrasal_construction: question marker (introduces a yes/no question))

### fr-008 (fr)
Source: C'était l'établissement de l'honorable Batulcar, sorte de Barnum américain, directeur d'une troupe de saltimbanques, jongleurs, clowns, acrobates, équilibristes, gymnastes, qui, suivant l'affiche, donnait ses dernières représentations avant de quitter l'empire du Soleil pour les États de l'Union.
Translation: It was the establishment of the honorable Batulcar, a kind of American Barnum, director of a troupe of acrobats, jugglers, clowns, acrobats, tightrope walkers, gymnasts, who, according to the poster, was giving its last performances before leaving the Empire of the Sun for the States of the Union.
Source tokens: C'était l'établissement de l'honorable Batulcar sorte de Barnum américain directeur d'une troupe de saltimbanques jongleurs clowns acrobates équilibristes gymnastes qui suivant l'affiche donnait ses dernières représentations avant de quitter l'empire du Soleil pour les États de l'Union
Translation tokens: It was the establishment of the honorable Batulcar a kind of American Barnum director of a troupe of acrobats jugglers clowns acrobats tightrope walkers gymnasts who according to the poster was giving its last performances before leaving the Empire of the Sun for the States of the Union
Gold (source indices):
  [5,6] sorte de (collocation: kind of; sort of)
  [26,27] avant de (phrasal_construction: before (+ infinitive))
English detected:
  EN [26,27] according to (compound preposition: as stated by)
  → SRC [20] — MISS
Missed:
  [5,6] sorte de (collocation: kind of; sort of)
  [26,27] avant de (phrasal_construction: before (+ infinitive))

### fr-010 (fr)
Source: Il avait commencé par se dire: «Quelle folie!» et maintenant il répétait: «Pourquoi pas, après tout? C'est une chance, peut-être la seule, et avec de tels abrutis!…»
Translation: He had started by telling himself: "What madness!" and now he was repeating: "Why not, after all? It's a chance, perhaps the only one, and with such idiots!…"
Source tokens: Il avait commencé par se dire Quelle folie et maintenant il répétait Pourquoi pas après tout C'est une chance peut-être la seule et avec de tels abrutis
Translation tokens: He had started by telling himself What madness and now he was repeating Why not after all It's a chance perhaps the only one and with such idiots
Gold (source indices):
  [12,13] Pourquoi pas (idiom: why not)
  [14,15] après tout (idiom: after all)
English detected:
  EN [15,16] after all (idiom: despite what was said; anyway)
  → SRC [14,15] — MATCH
Missed:
  [12,13] Pourquoi pas (idiom: why not)

### fr-011 (fr)
Source: —Non, Sir Francis, cela était prévu.
Translation: —No, Sir Francis, that was expected.
Source tokens: Non Sir Francis cela était prévu
Translation tokens: No Sir Francis that was expected
Gold: (none)
English detected: (none)

### fr-012 (fr)
Source: «Que l'on ne laisse pas baisser les feux, répondit Mr. Fogg. Au contraire. Que l'on charge les soupapes».
Translation: 'Let the fires not be lowered,' replied Mr. Fogg. 'On the contrary. Let the valves be charged.'
Source tokens: Que l'on ne laisse pas baisser les feux répondit Mr Fogg Au contraire Que l'on charge les soupapes
Translation tokens: Let the fires not be lowered replied Mr Fogg On the contrary Let the valves be charged
Gold (source indices):
  [11,12] Au contraire (phrasal_construction: on the contrary)
English detected:
  EN [9,10,11] On the contrary (idiom: expressing the opposite viewpoint)
  → SRC [11,12] — MATCH

### fr-014 (fr)
Source: Mr. Fogg laissa dire sans prononcer une parole. Passepartout, tout honteux, répétait que «ça n'en valait pas la peine»!
Translation: Mr. Fogg let it be said without uttering a word. Passepartout, thoroughly ashamed, repeated that 'it was not worth it'!
Source tokens: Mr Fogg laissa dire sans prononcer une parole Passepartout tout honteux répétait que ça n'en valait pas la peine
Translation tokens: Mr Fogg let it be said without uttering a word Passepartout thoroughly ashamed repeated that it was not worth it
Gold (source indices):
  [14,15,16,17,18] n'en valait pas la peine (idiom: it wasn't worth it (ne pas valoir la peine))
English detected:
  EN [2,3,4,5] let it be said (idiom: may be said)
  → SRC [2,3] — MISS
  EN [6,7,8,9] without uttering a word (idiom: silently)
  → SRC [4,5,6,7] — MISS
  EN [17,18,19] not worth it (idiom: not worthwhile)
  → SRC [14,15,16,18] — MISS
Missed:
  [14,15,16,17,18] n'en valait pas la peine (idiom: it wasn't worth it (ne pas valoir la peine))

### fr-016 (fr)
Source: —Rien», répondit Passepartout en vidant encore une fois son verre.
Translation: 'Nothing,' replied Passepartout, emptying his glass once again.
Source tokens: Rien répondit Passepartout en vidant encore une fois son verre
Translation tokens: Nothing replied Passepartout emptying his glass once again
Gold (source indices):
  [5,6,7] encore une fois (collocation: once again)
English detected:
  EN [6,7] once again (idiom: again)
  → SRC [5,6,7] — MATCH

### fr-017 (fr)
Source: Il y avait plusieurs locomotives de grande vitesse en pression; mais, attendu les exigences du service, le train spécial ne put quitter la gare avant trois heures.
Translation: There were several high-speed locomotives under pressure; but, given the requirements of the service, the special train could not leave the station before three o'clock.
Source tokens: Il y avait plusieurs locomotives de grande vitesse en pression mais attendu les exigences du service le train spécial ne put quitter la gare avant trois heures
Translation tokens: There were several high-speed locomotives under pressure but given the requirements of the service the special train could not leave the station before three o'clock
Gold (source indices):
  [0,1,2] Il y avait (idiom: there was/there were)
  [5,6,7] de grande vitesse (collocation: high-speed)
  [8,9] en pression (collocation: under pressure; with steam up)
English detected:
  EN [5,6] under pressure (collocation: stressed)
  → SRC [8,9] — MATCH
Missed:
  [0,1,2] Il y avait (idiom: there was/there were)
  [5,6,7] de grande vitesse (collocation: high-speed)

### fr-018 (fr)
Source: En ce moment, un personnage qui l'observait avec attention s'approcha de lui. C'était l'inspecteur Fix, qui le salua et lui dit:
Translation: At this moment, a character who was watching him with attention approached him.
Source tokens: En ce moment un personnage qui l'observait avec attention s'approcha de lui C'était l'inspecteur Fix qui le salua et lui dit
Translation tokens: At this moment a character who was watching him with attention approached him
Gold (source indices):
  [0,1,2] En ce moment (collocation: at this moment)
English detected: (none)
Missed:
  [0,1,2] En ce moment (collocation: at this moment)

### fr-021 (fr)
Source: —Avec notre train.»
Translation: —With our train.
Source tokens: Avec notre train
Translation tokens: With our train
Gold: (none)
English detected: (none)

### fr-022 (fr)
Source: «Non! il n'y a pas moyen de passer! Le pont de Medicine-Bow est ébranlé et ne supporterait pas le poids du train.»
Translation: "No! there's no way to cross! The Medicine-Bow bridge is shaken and wouldn't support the weight of the train."
Source tokens: Non il n'y a pas moyen de passer Le pont de Medicine-Bow est ébranlé et ne supporterait pas le poids du train
Translation tokens: No there's no way to cross The Medicine-Bow bridge is shaken and wouldn't support the weight of the train
Gold (source indices):
  [2,3,4,5,6] n'y a pas moyen de (idiom: there is no way to)
English detected:
  EN [2,3] no way (idiom: impossible / not possible)
  → SRC [2,4,5] — MISS
Missed:
  [2,3,4,5,6] n'y a pas moyen de (idiom: there is no way to)

### fr-023 (fr)
Source: On comprend bien que le mariage se fit quarante-huit heures plus tard, et Passepartout, superbe, resplendissant, éblouissant, y figura comme témoin de la jeune femme. Ne l'avait-il pas sauvée, et ne lui devait-on pas cet honneur?
Translation: It is well understood that the marriage took place forty-eight hours later, and Passepartout, superb, resplendent, dazzling, figured there as a witness for the young woman.
Source tokens: On comprend bien que le mariage se fit quarante-huit heures plus tard et Passepartout superbe resplendissant éblouissant y figura comme témoin de la jeune femme Ne l'avait-il pas sauvée et ne lui devait-on pas cet honneur
Translation tokens: It is well understood that the marriage took place forty-eight hours later and Passepartout superb resplendent dazzling figured there as a witness for the young woman
Gold (source indices):
  [10,11] plus tard (collocation: later)
English detected:
  EN [7,8] took place (collocation: occurred)
  → SRC [6,7] — MISS
Missed:
  [10,11] plus tard (collocation: later)

### fr-024 (fr)
Source: Le restaurant de l'hôtel était confortable. Mr. Fogg et Mrs. Aouda s'installèrent devant une table et furent abondamment servis dans des plats lilliputiens par des Nègres du plus beau noir.
Translation: The hotel restaurant was comfortable.
Source tokens: Le restaurant de l'hôtel était confortable Mr Fogg et Mrs Aouda s'installèrent devant une table et furent abondamment servis dans des plats lilliputiens par des Nègres du plus beau noir
Translation tokens: The hotel restaurant was comfortable
Gold: (none)
English detected: (none)

### fr-025 (fr)
Source: —Écumeur de mer!
Translation: —Sea rover!
Source tokens: Écumeur de mer
Translation tokens: Sea rover
Gold (source indices):
  [0,1,2] Écumeur de mer (idiom: pirate; sea rover)
English detected: (none)
Missed:
  [0,1,2] Écumeur de mer (idiom: pirate; sea rover)

### fr-026 (fr)
Source: Phileas Fogg, aussi maître de lui que si cette condamnation ne l'eût pas concerné, n'avait pas même froncé le sourcil. Mais au moment où le greffier appelait une autre cause, il se leva et dit:
Translation: Phileas Fogg, as composed as if this condemnation did not concern him, had not even raised an eyebrow.
Source tokens: Phileas Fogg aussi maître de lui que si cette condamnation ne l'eût pas concerné n'avait pas même froncé le sourcil Mais au moment où le greffier appelait une autre cause il se leva et dit
Translation tokens: Phileas Fogg as composed as if this condemnation did not concern him had not even raised an eyebrow
Gold (source indices):
  [17,18,19] froncé le sourcil (collocation: to frown (froncer le sourcil))
  [21,22,23] au moment où (phrasal_construction: at the moment when)
English detected:
  EN [4,5] as if (compound conjunction: as though)
  → SRC [3,4,5,6,7] — MISS
  EN [15,16,17] raised an eyebrow (idiom: show surprise or skepticism)
  → SRC [17,19] — MISS
Missed:
  [17,18,19] froncé le sourcil (collocation: to frown (froncer le sourcil))
  [21,22,23] au moment où (phrasal_construction: at the moment when)

### fr-027 (fr)
Source: De temps en temps on apercevait la côte à travers les brumes déchirées, mais pas un navire en vue. La Tankadère était seule à tenir la mer.
Translation: From time to time the coast could be seen through the torn fog, but not a ship in sight.
Source tokens: De temps en temps on apercevait la côte à travers les brumes déchirées mais pas un navire en vue La Tankadère était seule à tenir la mer
Translation tokens: From time to time the coast could be seen through the torn fog but not a ship in sight
Gold (source indices):
  [0,1,2,3] De temps en temps (idiom: from time to time)
  [8,9] à travers (phrasal_construction: through (compound preposition))
  [17,18] en vue (idiom: in sight)
English detected:
  EN [0,1,2,3] From time to time (collocation: occasionally)
  → SRC [0,1,2,3] — MATCH
  EN [17,18] in sight (collocation: visible)
  → SRC [17,18] — MATCH
Missed:
  [8,9] à travers (phrasal_construction: through (compound preposition))

### fr-028 (fr)
Source: —À bord des paquebots, reprit l'inspecteur, vous aviez l'habitude de faire votre whist?
Translation: "On board the liners," the inspector went on, "you used to play whist?
Source tokens: À bord des paquebots reprit l'inspecteur vous aviez l'habitude de faire votre whist
Translation tokens: On board the liners the inspector went on you used to play whist
Gold (source indices):
  [0,1] À bord (phrasal_construction: on board (compound preposition))
  [7,8,9] aviez l'habitude de (idiom: used to; were accustomed to (avoir l'habitude de))
English detected:
  EN [0,1] On board (idiom: in agreement / participating)
  → SRC [0,1] — MATCH
  EN [9,10] used to (idiom: formerly, in the past)
  → SRC [7,8,9] — MATCH

### fr-029 (fr)
Source: Phileas Fogg comprit ce qui se passait dans l'esprit de Mrs. Aouda, et, pour la rassurer, il lui offrit, très froidement d'ailleurs, de la conduire à Hong-Kong, où elle demeurerait jusqu'à ce que cette affaire fût assoupie.
Translation: Phileas Fogg understood what was going on in Mrs. Aouda's mind, and, to reassure her, he offered, very coldly nonetheless, to take her to Hong Kong, where she would stay until this matter had blown over.
Source tokens: Phileas Fogg comprit ce qui se passait dans l'esprit de Mrs Aouda et pour la rassurer il lui offrit très froidement d'ailleurs de la conduire à Hong-Kong où elle demeurerait jusqu'à ce que cette affaire fût assoupie
Translation tokens: Phileas Fogg understood what was going on in Mrs Aouda's mind and to reassure her he offered very coldly nonetheless to take her to Hong Kong where she would stay until this matter had blown over
Gold (source indices):
  [30,31,32] jusqu'à ce que (phrasal_construction: until (subordinating conjunction))
English detected:
  EN [34,35] blown over (idiom: to pass, to cease, problem ends)
  → SRC [36] — MISS
Missed:
  [30,31,32] jusqu'à ce que (phrasal_construction: until (subordinating conjunction))

### fr-006 (fr)
Source: À huit heures, Passepartout avait préparé le modeste sac qui contenait sa garde-robe et celle de son maître; puis, l'esprit encore troublé, il quitta sa chambre, dont il ferma soigneusement la porte, et il rejoignit Mr. Fogg.
Translation: At eight o'clock, Passepartout had prepared the modest bag that contained his wardrobe and that of his master; then, his mind still troubled, he left his room, which he carefully closed the door to, and he joined Mr. Fogg.
Source tokens: À huit heures Passepartout avait préparé le modeste sac qui contenait sa garde-robe et celle de son maître puis l'esprit encore troublé il quitta sa chambre dont il ferma soigneusement la porte et il rejoignit Mr Fogg
Translation tokens: At eight o'clock Passepartout had prepared the modest bag that contained his wardrobe and that of his master then his mind still troubled he left his room which he carefully closed the door to and he joined Mr Fogg
Gold: (none)
English detected: (none)

### fr-009 (fr)
Source: La brise mollissait sensiblement, mais heureusement la Mer tombait avec elle. La goélette se couvrit de toile. Flèches, voiles d'étais, contre-foc, tout portait, et la mer écumait sous l'étrave.
Translation: The breeze was easing off noticeably, but fortunately the Sea was dropping with it.
Source tokens: La brise mollissait sensiblement mais heureusement la Mer tombait avec elle La goélette se couvrit de toile Flèches voiles d'étais contre-foc tout portait et la mer écumait sous l'étrave
Translation tokens: The breeze was easing off noticeably but fortunately the Sea was dropping with it
Gold: (none)
English detected: (none)

### fr-032 (fr)
Source: En attendant l'arrivée du Mongolia, deux hommes se promenaient sur le quai au milieu de la foule d'indigènes et d'étrangers qui affluent dans cette ville, naguère une bourgade, à laquelle la grande oeuvre de M. de Lesseps assure un avenir considérable.
Translation: While waiting for the arrival of the Mongolia, two men were strolling on the quay amidst the crowd of natives and foreigners who flock to this town, once a small village, to which the great work of Mr. de Lesseps ensures a considerable future.
Source tokens: En attendant l'arrivée du Mongolia deux hommes se promenaient sur le quai au milieu de la foule d'indigènes et d'étrangers qui affluent dans cette ville naguère une bourgade à laquelle la grande oeuvre de M de Lesseps assure un avenir considérable
Translation tokens: While waiting for the arrival of the Mongolia two men were strolling on the quay amidst the crowd of natives and foreigners who flock to this town once a small village to which the great work of Mr de Lesseps ensures a considerable future
Gold (source indices):
  [0,1] En attendant (phrasal_construction: while waiting; in the meantime)
  [12,13] au milieu (phrasal_construction: in the middle (compound preposition))
English detected: (none)
Missed:
  [0,1] En attendant (phrasal_construction: while waiting; in the meantime)
  [12,13] au milieu (phrasal_construction: in the middle (compound preposition))

### fr-033 (fr)
Source: —C'est une plaisanterie!
Translation: —It's a joke!
Source tokens: C'est une plaisanterie
Translation tokens: It's a joke
Gold: (none)
English detected: (none)

### fr-035 (fr)
Source: —Non, répondit Mr. Fogg.
Translation: —'No,' replied Mr. Fogg.
Source tokens: Non répondit Mr Fogg
Translation tokens: No replied Mr Fogg
Gold: (none)
English detected: (none)

### fr-038 (fr)
Source: Phileas Fogg avait, «sans s'en douter», gagné un jour sur son itinéraire,—et cela uniquement parce qu'il avait fait le tour du monde en allant vers l'est, et il eût, au contraire, perdu ce jour en allant en sens inverse, soit vers l'ouest.
Translation: Phileas Fogg had, "without realizing it", gained a day on his itinerary,—and this solely because he had traveled around the world going east, and he would, on the contrary, have lost this day if he had gone in the opposite direction, that is to say, west.
Source tokens: Phileas Fogg avait sans s'en douter gagné un jour sur son itinéraire et cela uniquement parce qu'il avait fait le tour du monde en allant vers l'est et il eût au contraire perdu ce jour en allant en sens inverse soit vers l'ouest
Translation tokens: Phileas Fogg had without realizing it gained a day on his itinerary and this solely because he had traveled around the world going east and he would on the contrary have lost this day if he had gone in the opposite direction that is to say west
Gold (source indices):
  [3,4,5] sans s'en douter (idiom: without suspecting/realizing)
  [19,20,21,22] le tour du monde (collocation: round the world; world tour)
  [30,31] au contraire (phrasal_construction: on the contrary)
English detected:
  EN [27,28,29] on the contrary (idiom: opposite of what was previously stated)
  → SRC [30,31] — MATCH
  EN [19,20,21] around the world (collocation: globally, traveling worldwide)
  → SRC [20,22] — MISS
  EN [38,39,40,41] in the opposite direction (collocation: opposite way)
  → SRC [37,38,39] — MISS
Missed:
  [3,4,5] sans s'en douter (idiom: without suspecting/realizing)
  [19,20,21,22] le tour du monde (collocation: round the world; world tour)

### fr-039 (fr)
Source: —Non, quand même vous me paieriez deux cents dollars!
Translation: "No, even if you paid me two hundred dollars!"
Source tokens: Non quand même vous me paieriez deux cents dollars
Translation tokens: No even if you paid me two hundred dollars
Gold (source indices):
  [1,2] quand même (idiom: even so; all the same)
English detected:
  EN [1,2] even if (compound conjunction: even in the case that)
  → SRC [1,2] — MATCH

### fr-040 (fr)
Source: —Mais, au moins, qu'ils rendent les souliers!» s'écria Passepartout avec un mouvement de rage.
Translation: "But at least let them return the shoes!" exclaimed Passepartout with a movement of rage.
Source tokens: Mais au moins qu'ils rendent les souliers s'écria Passepartout avec un mouvement de rage
Translation tokens: But at least let them return the shoes exclaimed Passepartout with a movement of rage
Gold (source indices):
  [1,2] au moins (collocation: at least)
English detected:
  EN [1,2] at least (collocation: minimum amount)
  → SRC [1,2] — MATCH

### fr-036 (fr)
Source: «En voilà qui coûtent cher! murmura-t-il. Plus de mille livres chacun! Sans compter qu'ils me gênent!»
Translation: "Look at that, how expensive! he murmured. More than a thousand pounds each! Not to mention they're a nuisance to me!"
Source tokens: En voilà qui coûtent cher murmura-t-il Plus de mille livres chacun Sans compter qu'ils me gênent
Translation tokens: Look at that how expensive he murmured More than a thousand pounds each Not to mention they're a nuisance to me
Gold (source indices):
  [3,4] coûtent cher (collocation: to cost dearly)
  [11,12] Sans compter (phrasal_construction: not to mention; without counting)
English detected:
  EN [13,14,15] Not to mention (idiom: used to add something, often something more extreme)
  → SRC [11,12] — MATCH
Missed:
  [3,4] coûtent cher (collocation: to cost dearly)

### it-028 (it)
Source: «Ho inteso,» disse il garzone, andandosene.
Translation: 'I understand,' said the boy, as he walked away.
Source tokens: Ho inteso disse il garzone andandosene
Translation tokens: 'I understand said the boy as he walked away
Gold: (none)
English detected: (none)

### it-029 (it)
Source: Il poeta, nauseato d'un simile schiamazzo, si chiude coi suoi pensieri e coi suoi libri, e medita.
Translation: The poet, nauseated by such a racket, shuts himself away with his thoughts and his books, and meditates.
Source tokens: Il poeta nauseato d'un simile schiamazzo si chiude coi suoi pensieri e coi suoi libri e medita
Translation tokens: The poet nauseated by such a racket shuts himself away with his thoughts and his books and meditates
Gold: (none)
English detected:
  EN [7,8,9] shuts himself away (idiom: withdraw or isolate oneself)
  → SRC [6,7] — MISS

### it-030 (it)
Source: «Me lo promettete?» disse Renzo, con una voce e con un viso divenuto, tutt'a un tratto, più umano.
Translation: 'Do you promise me that?' said Renzo, with a voice and with a face that had suddenly become more human.
Source tokens: Me lo promettete disse Renzo con una voce e con un viso divenuto tutt'a un tratto più umano
Translation tokens: Do you promise me that said Renzo with a voice and with a face that had suddenly become more human
Gold (source indices):
  [13,14,15] tutt'a un tratto (idiom: all of a sudden)
English detected: (none)
Missed:
  [13,14,15] tutt'a un tratto (idiom: all of a sudden)

### it-035 (it)
Source: «Se lo sa! Anzi questo è quel che gli mette più il diavolo addosso.»
Translation: 'If he knows! In fact, this is what gets on his nerves the most.'
Source tokens: Se lo sa Anzi questo è quel che gli mette più il diavolo addosso
Translation tokens: If he knows In fact this is what gets on his nerves the most
Gold (source indices):
  [9,11,12,13] mette il diavolo addosso (idiom: drives someone mad; causes trouble)
English detected:
  EN [3,4] In fact (collocation: actually, truly)
  → SRC [3] — MISS
  EN [8,9,10,11] gets on his nerves (idiom: irritates)
  → SRC [8,9,12,13] — MISS
Missed:
  [9,11,12,13] mette il diavolo addosso (idiom: drives someone mad; causes trouble)

### it-039 (it)
Source: «Oh povera me! Ma perchè è andato via così all'improvviso?»
Translation: 'Oh poor me! But why did he leave so suddenly?'
Source tokens: Oh povera me Ma perchè è andato via così all'improvviso
Translation tokens: Oh poor me But why did he leave so suddenly
Gold (source indices):
  [6,7] andato via (collocation: went away (andare via))
  [8,9] così all'improvviso (collocation: so suddenly)
English detected:
  EN [0,1,2] Oh poor me (idiom: expression of self‑pity)
  → SRC [0,1,2] — MISS
Missed:
  [6,7] andato via (collocation: went away (andare via))
  [8,9] così all'improvviso (collocation: so suddenly)

### it-040 (it)
Source: «Ma come sei conciato!»
Translation: 'But what a state you're in!'
Source tokens: Ma come sei conciato
Translation tokens: But what a state you're in
Gold: (none)
English detected:
  EN [1,2,3,4,5] what a state you're in (idiom: expressing that someone is in a terrible or chaotic condition)
  → SRC [1,2,3] — MISS

### it-043 (it)
Source: Così detto, si mosse; e don Abbondio gli andò dietro.
Translation: Having said that, he moved; and Don Abbondio followed him.
Source tokens: Così detto si mosse e don Abbondio gli andò dietro
Translation tokens: Having said that he moved and Don Abbondio followed him
Gold (source indices):
  [0,1] Così detto (phrasal_construction: having said that; with that said)
English detected:
  EN [0,1,2] Having said that (idiom: nevertheless; used to introduce a contrasting statement)
  → SRC [0,1] — MATCH

### it-037 (it)
Source: «Bene, benissimo,» disse il conte Attilio, al quale parve cosa molto garbata il far decidere un punto di cavalleria da un cappuccino; mentre il podestà, più infervorato di cuore nella questione, si chetava a stento, e con un certo viso, che pareva volesse dire: ragazzate.
Translation: "Well, very well," said Count Attilio, to whom it seemed a very charming thing to have a point of chivalry decided by a cappuccino;
Source tokens: Bene benissimo disse il conte Attilio al quale parve cosa molto garbata il far decidere un punto di cavalleria da un cappuccino mentre il podestà più infervorato di cuore nella questione si chetava a stento e con un certo viso che pareva volesse dire ragazzate
Translation tokens: Well very well said Count Attilio to whom it seemed a very charming thing to have a point of chivalry decided by a cappuccino
Gold (source indices):
  [33,34] a stento (collocation: barely; with difficulty)
English detected:
  EN [2,3] well said (idiom: expressing approval)
  → SRC [1,2] — MISS
Missed:
  [33,34] a stento (collocation: barely; with difficulty)

### de-002 (de)
Source: Release date: August 21, 2007 [eBook #22367] Most recently updated: December 29, 2017
Translation: Release date: August 21, 2007 [eBook #22367] Most recently updated: December 29, 2017
Source tokens: Release date August 21 2007 eBook 22367 Most recently updated December 29 2017
Translation tokens: Release date August 21 2007 eBook 22367 Most recently updated December 29 2017
Gold: (none)
English detected: (none)

### de-009 (de)
Source: Credits: Produced by Jana Srna, Alexander Bauer and the Online Distributed Proofreading Team at http://www.pgdp.net
Translation: Credits: Produced by Jana Srna, Alexander Bauer and the Online Distributed Proofreading Team at http://www.pgdp.net
Source tokens: Credits Produced by Jana Srna Alexander Bauer and the Online Distributed Proofreading Team at http www pgdp net
Translation tokens: Credits Produced by Jana Srna Alexander Bauer and the Online Distributed Proofreading Team at http www pgdp net
Gold: (none)
English detected: (none)

### es-050 (es)
Source: dirección, f., direction; destination; address; con — a, 65, 16, 85, 29, 124, 2, etc., towards, in the direction of.
Translation: direction, feminine noun; direction; destination; address; with — to, 65, 16, 85, 29, 124, 2, etc., towards, in the direction of.
Source tokens: dirección f direction destination address con a 65 16 85 29 124 2 etc towards in the direction of
Translation tokens: direction feminine noun direction destination address with to 65 16 85 29 124 2 etc towards in the direction of
Gold: (none)
English detected: (none)

### es-049 (es)
Source: sentado, da, adj., seated, sitting, 35, 15, etc.
Translation: seated, sitting (masculine and feminine forms of the adjective, used to describe something or someone that is in a sitting position)
Source tokens: sentado da adj seated sitting 35 15 etc
Translation tokens: seated sitting masculine and feminine forms of the adjective used to describe something or someone that is in a sitting position
Gold: (none)
English detected: (none)

### es-045 (es)
Source: despegar, v. a., to part, to open, (of the lips), 62, 20.
Translation: despegar, v.a., to part, to open, (of the lips), 62, 20.
Source tokens: despegar v a to part to open of the lips 62 20
Translation tokens: despegar v a to part to open of the lips 62 20
Gold: (none)
English detected: (none)

### es-039 (es)
Source: almuerzo, m., breakfast, luncheon, 81, 1; see note to 8, 5.
Translation: almuerzo, m., breakfast, luncheon, 81, 1; see note to 8, 5.
Source tokens: almuerzo m breakfast luncheon 81 1 see note to 8 5
Translation tokens: almuerzo m breakfast luncheon 81 1 see note to 8 5
Gold: (none)
English detected: (none)

### nl-oo-008 (nl)
Source: 'Ja,' zei Michiel aarzelend.
Translation: 'Yes,' Michiel said hesitantly.
Source tokens: Ja zei Michiel aarzelend
Translation tokens: Yes Michiel said hesitantly
Gold: (none)
English detected: (none)