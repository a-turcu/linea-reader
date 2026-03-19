# Expression Detection Evaluation: single-v5

Date: 2026-03-14T17:03:57.415Z

## Overall Metrics
- Precision: 39.3% (48/122)
- Recall: 46.2% (48/104)
- Over-detections (partial): 11
- Under-detections (partial): 6

## Per-Language Metrics

### DE
- Precision: 12.5% (1/8)
- Recall: 16.7% (1/6)
- Sentences: 15

### ES
- Precision: 63.6% (7/11)
- Recall: 63.6% (7/11)
- Sentences: 29

### FR
- Precision: 51.4% (19/37)
- Recall: 57.6% (19/33)
- Sentences: 30

### IT
- Precision: 25.0% (8/32)
- Recall: 29.6% (8/27)
- Sentences: 31

### NL
- Precision: 38.2% (13/34)
- Recall: 48.1% (13/27)
- Sentences: 30

## Detailed Log

### nl-co-001 (nl)
Source: “Dan mot je je beurt afwachten,” zei de moeder.
Tokens: Dan mot je je beurt afwachten zei de moeder
Gold: (none)
Predicted: (none)

### nl-co-002 (nl)
Source: “Wel neen!” zei de heer Witse.
Tokens: Wel neen zei de heer Witse
Gold:
  [0,1] Wel neen (idiom: emphatic refusal: 'well no!')
Predicted: (none)
Missed:
  [0,1] Wel neen (idiom: emphatic refusal: 'well no!')

### nl-co-003 (nl)
Source: “Zie je der hier nogal?” vraagt hij verder.
Tokens: Zie je der hier nogal vraagt hij verder
Gold: (none)
Predicted: (none)

### nl-oo-001 (nl)
Source: Met een vlammetje hoop ter grootte van een glimworm liep Michiel naar huis. Daar zat zijn moeder op een keukenstoel niks te doen. De commandant had haar niet te woord willen staan.
Tokens: Met een vlammetje hoop ter grootte van een glimworm liep Michiel naar huis Daar zat zijn moeder op een keukenstoel niks te doen De commandant had haar niet te woord willen staan
Gold:
  [4,5,6] ter grootte van (phrasal_construction: the size of)
  [28,29,30,31] te woord...staan (idiom: to speak to someone (te woord staan))
Predicted:
  [4,5,6] ter grootte van (compound preposition: the size of) — MATCH
  [20,21,22] niks te doen (idiom: nothing to do) — MISS
  [27,28,29,30] niet te woord willen staan (idiom: refused to speak to) — MISS
Missed:
  [28,29,30,31] te woord...staan (idiom: to speak to someone (te woord staan))

### nl-oo-003 (nl)
Source: 'Erica heeft niks verraden. Ze is er trouwens pas later bijgekomen.'
Tokens: Erica heeft niks verraden Ze is er trouwens pas later bijgekomen
Gold: (none)
Predicted:
  [2,3] niks verraden (idiom: didn't give anything away) — MISS

### nl-oo-005 (nl)
Source: 'Weet je dan geeneens dat ze Bertus gisteren weggehaald hebben?'
Tokens: Weet je dan geeneens dat ze Bertus gisteren weggehaald hebben
Gold: (none)
Predicted:
  [0,1,2,3] Weet je dan geeneens (idiom: don't you even know) — MISS

### nl-oo-006 (nl)
Source: De commandant begon, al zijn bewondering voor de adel ten spijt, uit zijn humeur te raken.
Tokens: De commandant begon al zijn bewondering voor de adel ten spijt uit zijn humeur te raken
Gold:
  [9,10] ten spijt (phrasal_construction: in spite of)
  [11,12,13,14,15] uit zijn humeur te raken (idiom: to lose one's temper)
Predicted:
  [9,10] ten spijt (compound preposition: despite) — MATCH
  [0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15] De commandant begon al zijn bewondering voor de adel ten spijt uit zijn humeur te raken (idiom: the commander was starting to lose his temper despite all his admiration for the nobility) — MISS
  [9,10] ten spijt (compound preposition: despite) — MATCH
  [11,12,13,14,15] uit zijn humeur raken (idiom: to lose one's temper) — MATCH

### nl-oo-013 (nl)
Source: Erica ging op een omgekeerde, verroeste emmer zitten. Michiel bleef heen en weer lopen.
Tokens: Erica ging op een omgekeerde verroeste emmer zitten Michiel bleef heen en weer lopen
Gold:
  [10,11,12] heen en weer (collocation: back and forth)
Predicted:
  [10,11,12] heen en weer (collocation: back and forth) — MATCH

### nl-oo-016 (nl)
Source: Hij haalt de vier stukken brief uit wat er over is van de enveloppe, strijkt ze glad en past ze aan elkaar. Dit staat er:
Tokens: Hij haalt de vier stukken brief uit wat er over is van de enveloppe strijkt ze glad en past ze aan elkaar Dit staat er
Gold:
  [7,8,9,10] wat er over is (idiom: what is left)
  [20,21] aan elkaar (collocation: together)
Predicted: (none)
Missed:
  [7,8,9,10] wat er over is (idiom: what is left)
  [20,21] aan elkaar (collocation: together)

### nl-oo-023 (nl)
Source: 'Ik heb maar vijf minuten werk hier,' zei Schafter. 'Als je even wacht, rijd ik met je terug.'
Tokens: Ik heb maar vijf minuten werk hier zei Schafter Als je even wacht rijd ik met je terug
Gold: (none)
Predicted: (none)

### nl-oo-030 (nl)
Source: Zo waren ze naar de Vlank gemarcheerd. Onderweg hadden ze geen kans gekregen om ervandoor te gaan, omdat een van de bewakers steeds op hen lette. Misschien vermoedde hij iets. Daarom moesten ze met hun ontvluchtingspoging wachten tot ze in het kamp waren. Voorlopig was het gelukt. Voor hoe lang?
Tokens: Zo waren ze naar de Vlank gemarcheerd Onderweg hadden ze geen kans gekregen om ervandoor te gaan omdat een van de bewakers steeds op hen lette Misschien vermoedde hij iets Daarom moesten ze met hun ontvluchtingspoging wachten tot ze in het kamp waren Voorlopig was het gelukt Voor hoe lang
Gold:
  [14,15,16] ervandoor te gaan (idiom: to run away/escape (ervandoor gaan))
Predicted:
  [13,14,15,16] ervandoor te gaan (idiom: to run away) — MISS
  [23,24] op hen (collocation: on them) — MISS
  [37,38] tot ze (compound conjunction: until they) — MISS
  [47,48] Voor hoe (fixed phrase: for how) — MISS
Missed:
  [14,15,16] ervandoor te gaan (idiom: to run away/escape (ervandoor gaan))

### nl-oo-032 (nl)
Source: 'Hij zou je misschien niet geloven. Ik zal proberen het briefje zo te schrijven dat iemand die mij niet kent er niks wijzer van wordt.'
Tokens: Hij zou je misschien niet geloven Ik zal proberen het briefje zo te schrijven dat iemand die mij niet kent er niks wijzer van wordt
Gold:
  [20,21,22,23,24] er niks wijzer van wordt (idiom: to be none the wiser)
Predicted:
  [20,21,22,23,24] er niks wijzer van wordt (idiom: none the wiser) — MATCH

### nl-oo-036 (nl)
Source: 'Hij probeerde te ontsnappen,' legde Michiel uit.
Tokens: Hij probeerde te ontsnappen legde Michiel uit
Gold: (none)
Predicted: (none)

### nl-oo-037 (nl)
Source: 'Ben van Hierden. Mijn zogenaamde oom. Al sinds jaar en dag een dikke vriend van mijn ouders. Ik zal hem mijn leven lang niet meer met oom aanspreken.'
Tokens: Ben van Hierden Mijn zogenaamde oom Al sinds jaar en dag een dikke vriend van mijn ouders Ik zal hem mijn leven lang niet meer met oom aanspreken
Gold:
  [6,7,8,9,10] Al sinds jaar en dag (idiom: for a very long time)
  [20,21,22] mijn leven lang (collocation: for one's whole life)
Predicted:
  [6,7,8,9,10] Al sinds jaar en dag (idiom: for a long time/for years) — MATCH
  [23,24] niet meer (collocation: no longer) — MISS
Missed:
  [20,21,22] mijn leven lang (collocation: for one's whole life)

### nl-oo-045 (nl)
Source: 'Mijn vader heeft nu eenmaal altijd het laatste woord,' zei hij.
Tokens: Mijn vader heeft nu eenmaal altijd het laatste woord zei hij
Gold:
  [3,4] nu eenmaal (idiom: just the way things are; inevitably)
  [6,7,8] het laatste woord (collocation: the last word / the final say)
Predicted:
  [4,5] nu eenmaal (collocation: simply/just how it is) — MISS
  [6,7,8] het laatste woord (idiom: the last word/final say) — MATCH
Missed:
  [3,4] nu eenmaal (idiom: just the way things are; inevitably)

### nl-oo-047 (nl)
Source: Michiel liet de knijpkat rusten en lichtte het verduisteringsgordijn op. Een inktzwart gat.
Tokens: Michiel liet de knijpkat rusten en lichtte het verduisteringsgordijn op Een inktzwart gat
Gold: (none)
Predicted: (none)

### nl-oo-049 (nl)
Source: 'Da's beter dan helder. We kunnen geen vorst gebruiken, ook al heb je twee dekens meegebracht. Houden we het zo?'
Tokens: Da's beter dan helder We kunnen geen vorst gebruiken ook al heb je twee dekens meegebracht Houden we het zo
Gold:
  [9,10] ook al (phrasal_construction: even though)
Predicted:
  [9,10] ook al (compound conjunction: even though/although) — MATCH
  [6,7,8] geen vorst gebruiken (idiom: can't use frost/cold - meaning we can't handle the cold) — MISS

### nl-oo-050 (nl)
Source: 'Donnerwetter,' vloekte de officier. Achter de balustrade van een balkon had hij een glimp gezien van de barones met een geweer. 'Dit kost u het leven,' brulde hij naar boven.
Tokens: Donnerwetter vloekte de officier Achter de balustrade van een balkon had hij een glimp gezien van de barones met een geweer Dit kost u het leven brulde hij naar boven
Gold:
  [21,22,23,24,25] Dit kost u het leven (idiom: this will cost you your life)
Predicted:
  [24,25] het leven (collocation: one's life) — MISS
Missed:
  [21,22,23,24,25] Dit kost u het leven (idiom: this will cost you your life)

### nl-hd-002 (nl)
Source: De rector keek mij aan. Ik zag iets in zijn blik wat ik er nog niet eerder in had gezien: iets neutraals, of eerder iets nietszeggends, iets wat net zo nietszeggend was als zijn visgraatpak. Tegelijkertijd leunde hij weer achterover, maar verder dan de eerste keer.
Tokens: De rector keek mij aan Ik zag iets in zijn blik wat ik er nog niet eerder in had gezien iets neutraals of eerder iets nietszeggends iets wat net zo nietszeggend was als zijn visgraatpak Tegelijkertijd leunde hij weer achterover maar verder dan de eerste keer
Gold:
  [28,29,32] net zo...als (phrasal_construction: just as...as)
Predicted:
  [3,4] keek...aan (separable verb: looked at) — MISS
Missed:
  [28,29,32] net zo...als (phrasal_construction: just as...as)

### nl-hd-003 (nl)
Source: 'Waarom komt Michel nooit bij zijn moeder op bezoek? Hoe lang ligt Claire er nu al? Dat is toch niet normaal, een zoon die zijn moeder niet zou willen zien.'
Tokens: Waarom komt Michel nooit bij zijn moeder op bezoek Hoe lang ligt Claire er nu al Dat is toch niet normaal een zoon die zijn moeder niet zou willen zien
Gold:
  [7,8] op bezoek (collocation: on a visit; visiting)
Predicted: (none)
Missed:
  [7,8] op bezoek (collocation: on a visit; visiting)

### nl-hd-007 (nl)
Source: 'Ik heb het ook meegemaakt. Toen ik zelf nog voor de klas stond. Het is een heel akelig gevoel. Het slaat het fundament weg onder alles. Onder alles waar je in geloofde. Is dat een beetje wat je nu doormaakt, Paul? Geloof je er nog wel in?'
Tokens: Ik heb het ook meegemaakt Toen ik zelf nog voor de klas stond Het is een heel akelig gevoel Het slaat het fundament weg onder alles Onder alles waar je in geloofde Is dat een beetje wat je nu doormaakt Paul Geloof je er nog wel in
Gold:
  [9,10,11,12] voor de klas stond (collocation: to stand in front of the class (be a teacher))
Predicted:
  [24,25,26] onder alles (collocation: under everything) — MISS
  [35,36] een beetje wat (collocation: a bit of what) — MISS
Missed:
  [9,10,11,12] voor de klas stond (collocation: to stand in front of the class (be a teacher))

### nl-hd-009 (nl)
Source: 'Ik weet niet,' zei ze, 'maar ik heb de laatste tijd de indruk dat Michel raar doet. Of niet raar, maar anders dan normaal. Afstandelijk. Vind jij dat ook?'
Tokens: Ik weet niet zei ze maar ik heb de laatste tijd de indruk dat Michel raar doet Of niet raar maar anders dan normaal Afstandelijk Vind jij dat ook
Gold:
  [8,9,10] de laatste tijd (collocation: lately)
  [21,22,23] anders dan normaal (collocation: different from normal; unusual)
Predicted:
  [8,9,10] de laatste tijd (collocation: lately) — MATCH
Missed:
  [21,22,23] anders dan normaal (collocation: different from normal; unusual)

### nl-hd-011 (nl)
Source: Michel keek me ernstig aan; ik had mijn woorden voorzichtig gekozen, omdat ik hem niet nogmaals aan het huilen wilde brengen. Maar zijn ogen waren al bijna droog, hij luisterde aandachtig en knikte toen langzaam met zijn hoofd.
Tokens: Michel keek me ernstig aan ik had mijn woorden voorzichtig gekozen omdat ik hem niet nogmaals aan het huilen wilde brengen Maar zijn ogen waren al bijna droog hij luisterde aandachtig en knikte toen langzaam met zijn hoofd
Gold:
  [16,17,18] aan het huilen (phrasal_construction: crying (progressive: aan het + infinitive))
Predicted:
  [15,16,17,18,19,20] nogmaals aan het huilen wilde brengen (idiom: wanted to make cry again) — MISS
Missed:
  [16,17,18] aan het huilen (phrasal_construction: crying (progressive: aan het + infinitive))

### nl-hd-015 (nl)
Source: 'Pas veel later verschenen de eerste onaangepaste negers in speelfilms,' zei Claire. 'Negers met baseballpetjes en patserige auto's: gewelddadige negers uit de slechtere buurten. Maar ze waren wel zichzelf. Ze waren in elk geval geen slap aftreksel van de blanken meer.'
Tokens: Pas veel later verschenen de eerste onaangepaste negers in speelfilms zei Claire Negers met baseballpetjes en patserige auto s gewelddadige negers uit de slechtere buurten Maar ze waren wel zichzelf Ze waren in elk geval geen slap aftreksel van de blanken meer
Gold:
  [32,33,34] in elk geval (idiom: in any case)
Predicted:
  [32,33,34] in elk geval (collocation: in any case) — MATCH

### nl-hd-016 (nl)
Source: 'O, dat is interessant,' zei Claire. 'Je houdt nog opties open. Ik dacht dat het voor jou allemaal al vaststond. Voor ons allemaal.'
Tokens: O dat is interessant zei Claire Je houdt nog opties open Ik dacht dat het voor jou allemaal al vaststond Voor ons allemaal
Gold: (none)
Predicted:
  [8,9,10] nog opties open (collocation: keeping options open) — MISS
  [15,16,17,18,19] voor jou allemaal al vaststond (idiom: was already set in stone for you) — MISS
  [20,21,22] Voor ons allemaal (collocation: for all of us) — MISS

### nl-hd-020 (nl)
Source: Waarschijnlijk had Serge 'Ik vind het gewoon discriminerend' willen zeggen, maar had hij dit op het nippertje ingeslikt.
Tokens: Waarschijnlijk had Serge Ik vind het gewoon discriminerend willen zeggen maar had hij dit op het nippertje ingeslikt
Gold:
  [14,15,16] op het nippertje (idiom: just in the nick of time; barely)
Predicted:
  [14,15,16] op het nippertje (idiom: at the last moment) — MATCH

### nl-hd-021 (nl)
Source: 'Nee,' zei Babette. 'Dat wil zeggen…' Haar ogen zochten steun bij mijn broer. 'Ik heb haar nog wel gesproken, vanmiddag.'
Tokens: Nee zei Babette Dat wil zeggen Haar ogen zochten steun bij mijn broer Ik heb haar nog wel gesproken vanmiddag
Gold:
  [3,4,5] Dat wil zeggen (idiom: that is to say)
Predicted:
  [3,4,5] Dat wil zeggen (idiom: that is to say) — MATCH

### nl-hd-023 (nl)
Source: Nadat hij tussen de struiken aan de overzijde uit het zicht was verdwenen, vroeg Claire: 'Hoe lang wist je het al?'
Tokens: Nadat hij tussen de struiken aan de overzijde uit het zicht was verdwenen vroeg Claire Hoe lang wist je het al
Gold:
  [8,9,10] uit het zicht (collocation: out of sight)
Predicted: (none)
Missed:
  [8,9,10] uit het zicht (collocation: out of sight)

### nl-hd-025 (nl)
Source: 'Daarom wilde ik ook bij elkaar komen,' zei Serge. 'Om gezamenlijk te bespreken hoe we het gaan doen.'
Tokens: Daarom wilde ik ook bij elkaar komen zei Serge Om gezamenlijk te bespreken hoe we het gaan doen
Gold:
  [4,5,6] bij elkaar komen (collocation: to come together; to meet)
Predicted:
  [4,5] bij elkaar (collocation: together) — MISS
Missed:
  [4,5,6] bij elkaar komen (collocation: to come together; to meet)

### de-004 (de)
Source: »Sie hat tausendmal recht,« sagte der Vater für sich. Die Mutter, die noch immer nicht genug Atem finden konnte, fing mit einem irrsinnigen Ausdruck der Augen dumpf in die vorgehaltene Hand zu husten an.
Tokens: Sie hat tausendmal recht sagte der Vater für sich Die Mutter die noch immer nicht genug Atem finden konnte fing mit einem irrsinnigen Ausdruck der Augen dumpf in die vorgehaltene Hand zu husten an
Gold:
  [7,8] für sich (collocation: to oneself)
  [12,13] noch immer (collocation: still)
Predicted:
  [2,3] tausendmal recht (idiom: absolutely right) — MISS
  [12,13,14] noch immer nicht (collocation: still not) — MISS
  [31,32,33] zu husten an (idiom: to cough at) — MISS
Missed:
  [7,8] für sich (collocation: to oneself)
  [12,13] noch immer (collocation: still)

### de-005 (de)
Source: COPYRIGHT KURT WOLFF VERLAG • LEIPZIG. 1917
Tokens: COPYRIGHT KURT WOLFF VERLAG LEIPZIG 1917
Gold: (none)
Predicted: (none)

### de-008 (de)
Source: Title: Die Verwandlung
Tokens: Title Die Verwandlung
Gold: (none)
Predicted: (none)

### de-011 (de)
Source: »Wenn er uns verstünde,« sagte der Vater halb fragend; die Schwester schüttelte aus dem Weinen heraus heftig die Hand zum Zeichen, daß daran nicht zu denken sei.
Tokens: Wenn er uns verstünde sagte der Vater halb fragend die Schwester schüttelte aus dem Weinen heraus heftig die Hand zum Zeichen daß daran nicht zu denken sei
Gold:
  [19,20] zum Zeichen (collocation: as a sign)
Predicted:
  [12,13,14,15] aus dem Weinen heraus (idiom: through/from crying) — MISS
  [19,20] zum Zeichen (collocation: as a sign) — MATCH

### de-012 (de)
Source: »Wenn er uns verstünde,« wiederholte der Vater und nahm durch Schließen der Augen die Überzeugung der Schwester von der Unmöglichkeit dessen in sich auf, »dann wäre vielleicht ein Übereinkommen mit ihm möglich. Aber so –«
Tokens: Wenn er uns verstünde wiederholte der Vater und nahm durch Schließen der Augen die Überzeugung der Schwester von der Unmöglichkeit dessen in sich auf dann wäre vielleicht ein Übereinkommen mit ihm möglich Aber so
Gold: (none)
Predicted:
  [9,10,11,12,13] durch Schließen der Augen (idiom: by closing one's eyes) — MISS

### de-013 (de)
Source: »Kind,« sagte der Vater mitleidig und mit auffallendem Verständnis, »was sollen wir aber tun?«
Tokens: Kind sagte der Vater mitleidig und mit auffallendem Verständnis was sollen wir aber tun
Gold: (none)
Predicted: (none)

### de-014 (de)
Source: Da öffnete sich die Tür des Schlafzimmers, und Herr Samsa erschien in seiner Livree, an einem Arm seine Frau, am anderen seine Tochter. Alle waren ein wenig verweint; Grete drückte bisweilen ihr Gesicht an den Arm des Vaters.
Tokens: Da öffnete sich die Tür des Schlafzimmers und Herr Samsa erschien in seiner Livree an einem Arm seine Frau am anderen seine Tochter Alle waren ein wenig verweint Grete drückte bisweilen ihr Gesicht an den Arm des Vaters
Gold:
  [25,26] ein wenig (collocation: a little)
Predicted: (none)
Missed:
  [25,26] ein wenig (collocation: a little)

### de-015 (de)
Source: Die Schwester zuckte nur die Achseln zum Zeichen der Ratlosigkeit, die sie nun während des Weinens im Gegensatz zu ihrer früheren Sicherheit ergriffen hatte.
Tokens: Die Schwester zuckte nur die Achseln zum Zeichen der Ratlosigkeit die sie nun während des Weinens im Gegensatz zu ihrer früheren Sicherheit ergriffen hatte
Gold:
  [16,17,18] im Gegensatz zu (phrasal_construction: in contrast to)
  [2,4,5] zuckte...die Achseln (collocation: to shrug one's shoulders (die Achseln zucken))
Predicted:
  [3,4,5] nur die Achseln zucken (idiom: to just shrug one's shoulders) — MISS
  [16,17] im Gegensatz zu (compound preposition: in contrast to) — MISS
Missed:
  [16,17,18] im Gegensatz zu (phrasal_construction: in contrast to)
  [2,4,5] zuckte...die Achseln (collocation: to shrug one's shoulders (die Achseln zucken))

### de-001 (de)
Source: GEDRUCKT BEI DIETSCH & BRÜCKNER • WEIMAR
Tokens: GEDRUCKT BEI DIETSCH BRÜCKNER WEIMAR
Gold: (none)
Predicted: (none)

### de-003 (de)
Source: VON FRANZ KAFKA
Tokens: VON FRANZ KAFKA
Gold: (none)
Predicted: (none)

### de-006 (de)
Source: BÜCHEREI »DER JÜNGSTE TAG« BAND 22/23
Tokens: BÜCHEREI DER JÜNGSTE TAG BAND 22 23
Gold: (none)
Predicted: (none)

### de-007 (de)
Source: KURT WOLFF VERLAG LEIPZIG
Tokens: KURT WOLFF VERLAG LEIPZIG
Gold: (none)
Predicted: (none)

### de-010 (de)
Source: Author: Franz Kafka
Tokens: Author Franz Kafka
Gold: (none)
Predicted: (none)

### es-002 (es)
Source: —¡Yo entraré delante! (exclamó el Alcalde de monterilla). ¡Para algo soy la Autoridad!—Sígueme, 94-5 Toñuelo, y V., sená Frasquita, espérese a la puerta hasta que yo la llame.
Tokens: Yo entraré delante exclamó el Alcalde de monterilla Para algo soy la Autoridad Sígueme 94-5 Toñuelo y V sená Frasquita espérese a la puerta hasta que yo la llame
Gold:
  [24,25] hasta que (phrasal_construction: until)
Predicted:
  [24,25] hasta que (compound conjunction: until) — MATCH

### es-005 (es)
Source: —Has pensado muy bien... (contestó el Molinero). 124-10 Pero tú, entretanto, vas a hacerme otro favor, y es dar a los pobres los colchones y ropa de nuestra cama, y ponerla toda de nuevo.—¡Yo no me acuesto donde ha sudado aquel bicho venenoso!
Tokens: Has pensado muy bien contestó el Molinero 124-10 Pero tú entretanto vas a hacerme otro favor y es dar a los pobres los colchones y ropa de nuestra cama y ponerla toda de nuevo Yo no me acuesto donde ha sudado aquel bicho venenoso
Gold:
  [32,33] de nuevo (collocation: again; anew)
Predicted:
  [33,34] de nuevo (collocation: again) — MISS
Missed:
  [32,33] de nuevo (collocation: again; anew)

### es-022 (es)
Source: morder, v. a., to bite; no se mordió la lengua, 2, 4, was not mealy-mouthed, was not abashed.
Tokens: morder v a to bite no se mordió la lengua 2 4 was not mealy-mouthed was not abashed
Gold:
  [5,6,7,8,9] no se mordió la lengua (idiom: didn't bite one's tongue; spoke freely)
Predicted:
  [6,7,8,9] se mordió la lengua (idiom: bit one's tongue) — MISS
Missed:
  [5,6,7,8,9] no se mordió la lengua (idiom: didn't bite one's tongue; spoke freely)

### es-026 (es)
Source: —¡No me digas más!... ¡No me digas más!...
Tokens: No me digas más No me digas más
Gold: (none)
Predicted:
  [0,1,2,3] No me digas más (idiom: don't tell me more / say no more) — MISS

### es-027 (es)
Source: —Por último: procure Usía escurrir el bulto antes del amanecer.—Ahora amanece a las seis...
Tokens: Por último procure Usía escurrir el bulto antes del amanecer Ahora amanece a las seis
Gold:
  [0,1] Por último (collocation: finally; lastly)
  [4,5,6] escurrir el bulto (idiom: to dodge responsibility; to slip away)
Predicted:
  [0,1] Por último (collocation: finally) — MATCH
  [4,5,6] escurrir el bulto (idiom: to pass the buck) — MATCH

### es-030 (es)
Source: —¿Quieres que vaya yo a la ciudad (cuchicheó la navarra), y le dé aviso al Corregidor de lo que nos sucede?... 58-20
Tokens: Quieres que vaya yo a la ciudad cuchicheó la navarra y le dé aviso al Corregidor de lo que nos sucede 58-20
Gold:
  [12,13] dé aviso (collocation: to give notice/warning (dar aviso))
Predicted: (none)
Missed:
  [12,13] dé aviso (collocation: to give notice/warning (dar aviso))

### es-041 (es)
Source: debajo de, prep., under, beneath.
Tokens: debajo de prep under beneath
Gold:
  [0,1] debajo de (phrasal_construction: under; beneath (compound preposition))
Predicted:
  [0,1] debajo de (compound preposition: under) — MATCH

### es-044 (es)
Source: hasta que, conj., until.
Tokens: hasta que conj until
Gold:
  [0,1] hasta que (phrasal_construction: until (compound conjunction))
Predicted:
  [0,1] hasta que (compound conjunction: until) — MATCH

### es-046 (es)
Source: Eran las dos de una tarde de Octubre.
Tokens: Eran las dos de una tarde de Octubre
Gold: (none)
Predicted: (none)

### es-047 (es)
Source: El loro dio en aquel momento un chillido. 34-20
Tokens: El loro dio en aquel momento un chillido 34-20
Gold:
  [3,4,5] en aquel momento (collocation: at that moment)
Predicted: (none)
Missed:
  [3,4,5] en aquel momento (collocation: at that moment)

### es-048 (es)
Source: —¡Peor que peor! ¡Serán dos niñas!... Hazme el favor de decirme sus nombres.
Tokens: Peor que peor Serán dos niñas Hazme el favor de decirme sus nombres
Gold:
  [0,1,2] Peor que peor (idiom: worse and worse; from bad to worse)
  [6,7,8,9] Hazme el favor de (idiom: do me the favor of; please)
Predicted:
  [0,1,2] Peor que peor (idiom: worse than worse) — MATCH
  [6,7,8,9] Hazme el favor (idiom: do me the favor) — MATCH

### es-001 (es)
Source: aconsejar, v. a., to counsel, to advise.
Tokens: aconsejar v a to counsel to advise
Gold: (none)
Predicted: (none)

### es-006 (es)
Source: baile, m., dance.
Tokens: baile m dance
Gold: (none)
Predicted: (none)

### es-008 (es)
Source: pecado, m., sin.
Tokens: pecado m sin
Gold: (none)
Predicted:
  [0,1] pecado m (idiom: well, well/sin) — MISS

### es-009 (es)
Source: vulgar, adj., common.
Tokens: vulgar adj common
Gold: (none)
Predicted: (none)

### es-010 (es)
Source: ronda, f., round, patrol, 51, 11.
Tokens: ronda f round patrol 51 11
Gold: (none)
Predicted: (none)

### es-011 (es)
Source: consejo, m., counsel, advice.
Tokens: consejo m counsel advice
Gold: (none)
Predicted: (none)

### es-015 (es)
Source: Francia, f., France.
Tokens: Francia f France
Gold: (none)
Predicted: (none)

### es-019 (es)
Source: Cleveland, December, 1906.
Tokens: Cleveland December 1906
Gold: (none)
Predicted: (none)

### es-028 (es)
Source: cuarenta, adj. num., forty.
Tokens: cuarenta adj num forty
Gold: (none)
Predicted: (none)

### es-034 (es)
Source: texto, m., text.
Tokens: texto m text
Gold: (none)
Predicted: (none)

### es-036 (es)
Source: realismo, m., realism.
Tokens: realismo m realism
Gold: (none)
Predicted: (none)

### es-038 (es)
Source: montaña, f., mountain.
Tokens: montaña f mountain
Gold: (none)
Predicted: (none)

### es-040 (es)
Source: muerto, ta, adj., dead.
Tokens: muerto ta adj dead
Gold: (none)
Predicted: (none)

### es-043 (es)
Source: tabaco, m., tobacco.
Tokens: tabaco m tobacco
Gold: (none)
Predicted: (none)

### it-002 (it)
Source: «Sì, bravo; dello stufato.»
Tokens: Sì bravo dello stufato
Gold: (none)
Predicted: (none)

### it-003 (it)
Source: —Prepotenti! birboni!—pensò Renzo:—questi non sono i superiori. «Via,» disse poi, nascondendo a stento l'agitazione crescente, «via, ditemi chi è.»
Tokens: Prepotenti birboni pensò Renzo questi non sono i superiori Via disse poi nascondendo a stento l'agitazione crescente via ditemi chi è
Gold:
  [13,14] a stento (collocation: barely; with difficulty)
Predicted:
  [17,18] Via ditemi (idiom: come on tell me) — MISS
Missed:
  [13,14] a stento (collocation: barely; with difficulty)

### it-004 (it)
Source: «Ho odiato anch'io: io, che t'ho ripreso per un pensiero, per una parola, l'uomo ch'io odiavo cordialmente, che odiavo da gran tempo, io l'ho ucciso.»
Tokens: Ho odiato anch'io io che t'ho ripreso per un pensiero per una parola l'uomo ch'io odiavo cordialmente che odiavo da gran tempo io l'ho ucciso
Gold:
  [19,20,21] da gran tempo (collocation: for a long time)
Predicted:
  [19,20,21] da gran tempo (idiom: for a long time) — MATCH

### it-006 (it)
Source: «A rivederci, Lucia...! e anche lei, dunque, quella buona signora,» disse Renzo, non trovando parole che significassero quello che sentiva.
Tokens: A rivederci Lucia e anche lei dunque quella buona signora disse Renzo non trovando parole che significassero quello che sentiva
Gold:
  [0,1] A rivederci (idiom: goodbye)
Predicted:
  [14,15,16,17,18,19] trovando parole che significassero quello che (idiom: couldn't find the words to express what) — MISS
Missed:
  [0,1] A rivederci (idiom: goodbye)

### it-007 (it)
Source: «Da chi vuol farvi del bene,» rispondeva la vecchia, «da un gran.... Fortunati quelli a cui vuol far del bene. Buon per voi, buon per voi. Non abbiate paura, state allegra, chè m'ha comandato di farvi coraggio. Glielo direte, eh? che v'ho fatto coraggio?»
Tokens: Da chi vuol farvi del bene rispondeva la vecchia da un gran Fortunati quelli a cui vuol far del bene Buon per voi buon per voi Non abbiate paura state allegra chè m'ha comandato di farvi coraggio Glielo direte eh che v'ho fatto coraggio
Gold:
  [3,4,5] farvi del bene (collocation: to do you good (fare del bene))
  [35,36] farvi coraggio (idiom: to encourage you (fare coraggio))
  [41,42,43] v'ho fatto coraggio (idiom: I gave you courage (fare coraggio))
Predicted:
  [20,21,22,23,24] Buon per voi buon per voi (idiom: good for you, good for you) — MISS
  [42,43] fatto coraggio (idiom: given courage) — MISS
Missed:
  [3,4,5] farvi del bene (collocation: to do you good (fare del bene))
  [35,36] farvi coraggio (idiom: to encourage you (fare coraggio))
  [41,42,43] v'ho fatto coraggio (idiom: I gave you courage (fare coraggio))

### it-008 (it)
Source: «Scappano, eh? il signor curato e la compagnia,» disse il sarto.
Tokens: Scappano eh il signor curato e la compagnia disse il sarto
Gold: (none)
Predicted: (none)

### it-009 (it)
Source: «Cosa pensate di fare?»
Tokens: Cosa pensate di fare
Gold: (none)
Predicted: (none)

### it-010 (it)
Source: «Se vai domani, vengo anch'io,» disse un terzo; poi un altro, poi un altro.
Tokens: Se vai domani vengo anch'io disse un terzo poi un altro poi un altro
Gold: (none)
Predicted: (none)

### it-013 (it)
Source: «Per sua bontà.»
Tokens: Per sua bontà
Gold:
  [0,1,2] Per sua bontà (idiom: out of his/her kindness; please (polite formula))
Predicted:
  [0,1,2] Per sua bontà (idiom: for his goodness) — MATCH

### it-014 (it)
Source: «Sarà,» disse il cugino: «ma il padre.... come si chiama il padre?»
Tokens: Sarà disse il cugino ma il padre come si chiama il padre
Gold:
  [7,8,9] come si chiama (idiom: what is (someone's) name)
Predicted: (none)
Missed:
  [7,8,9] come si chiama (idiom: what is (someone's) name)

### it-015 (it)
Source: «Che volete, bravo giovine?»
Tokens: Che volete bravo giovine
Gold: (none)
Predicted:
  [0,1,2,3] Che volete bravo giovine (idiom: what's wrong with you, young man) — MISS

### it-016 (it)
Source: «Dico che costui è un appaltatore di delitti, un disperato, che tiene corrispondenza co' disperati più furiosi, e che può esser mandato....»
Tokens: Dico che costui è un appaltatore di delitti un disperato che tiene corrispondenza co disperati più furiosi e che può esser mandato
Gold:
  [11,12] tiene corrispondenza (collocation: to keep correspondence (tenere corrispondenza))
Predicted: (none)
Missed:
  [11,12] tiene corrispondenza (collocation: to keep correspondence (tenere corrispondenza))

### it-017 (it)
Source: «Dio sa quant'è che non avete mangiato!»
Tokens: Dio sa quant'è che non avete mangiato
Gold:
  [0,1] Dio sa (idiom: God knows)
Predicted:
  [0,1,2] Dio sa quant'è (idiom: God knows how much) — MISS
Missed:
  [0,1] Dio sa (idiom: God knows)

### it-018 (it)
Source: «Tornate pure a casa; e abbiate giudizio,» riprese il notaio.
Tokens: Tornate pure a casa e abbiate giudizio riprese il notaio
Gold:
  [5,6] abbiate giudizio (idiom: be sensible; use good judgment)
Predicted: (none)
Missed:
  [5,6] abbiate giudizio (idiom: be sensible; use good judgment)

### it-020 (it)
Source: «Or bene,» gli disse il bravo, all'orecchio, ma in tono solenne di comando, «questo matrimonio non s'ha da fare, nè domani, nè mai.»
Tokens: Or bene gli disse il bravo all'orecchio ma in tono solenne di comando questo matrimonio non s'ha da fare nè domani nè mai
Gold:
  [0,1] Or bene (idiom: well then)
  [15,16,17,18] non s'ha da fare (idiom: must not be done; is not to happen)
  [19,21] nè...nè (phrasal_construction: neither...nor)
Predicted:
  [0,1] Or bene (idiom: well then/all right) — MATCH
  [19,20,21,22] nè domani nè mai (idiom: never ever) — MISS
Missed:
  [15,16,17,18] non s'ha da fare (idiom: must not be done; is not to happen)
  [19,21] nè...nè (phrasal_construction: neither...nor)

### it-021 (it)
Source: «Tu vedi laggiù quella carrozza!» le disse il signore.
Tokens: Tu vedi laggiù quella carrozza le disse il signore
Gold: (none)
Predicted: (none)

### it-022 (it)
Source: «Sì, che lo credo.»
Tokens: Sì che lo credo
Gold: (none)
Predicted: (none)

### it-023 (it)
Source: «Un po' di luogo,» aggiungeva subito: «vengo per condurlo in prigione, per dargli il giusto gastigo che si merita:» e soggiungeva sottovoce «si es culpable.» Chinandosi poi innanzi verso il cocchiere, gli diceva in fretta: «adelante, Pedro, si puedes.»
Tokens: Un po di luogo aggiungeva subito vengo per condurlo in prigione per dargli il giusto gastigo che si merita e soggiungeva sottovoce si es culpable Chinandosi poi innanzi verso il cocchiere gli diceva in fretta adelante Pedro si puedes
Gold:
  [0,1,2] Un po' di (collocation: a little of (un po' di))
  [33,34] in fretta (collocation: quickly; in a hurry)
Predicted:
  [5,6] subito vengo (idiom: I'm coming right away) — MISS
  [33,34] in fretta (collocation: in a hurry) — MATCH
Missed:
  [0,1,2] Un po' di (collocation: a little of (un po' di))

### it-025 (it)
Source: Lucia diventò rossa, e abbassò la testa.
Tokens: Lucia diventò rossa e abbassò la testa
Gold:
  [4,5,6] abbassò la testa (collocation: lowered her head (abbassare la testa))
Predicted: (none)
Missed:
  [4,5,6] abbassò la testa (collocation: lowered her head (abbassare la testa))

### it-011 (it)
Source: «Viene a liberarvi; non è più quello; è diventato buono: sentite che vi chiede perdono?» diceva la buona donna all'orecchio di Lucia.
Tokens: Viene a liberarvi non è più quello è diventato buono sentite che vi chiede perdono diceva la buona donna all'orecchio di Lucia
Gold:
  [3,4,5] non è più (collocation: is no longer)
  [13,14] chiede perdono (collocation: to ask for forgiveness (chiedere perdono))
Predicted:
  [16,17,18] la buona donna (idiom: the good woman/good soul) — MISS
Missed:
  [3,4,5] non è più (collocation: is no longer)
  [13,14] chiede perdono (collocation: to ask for forgiveness (chiedere perdono))

### it-012 (it)
Source: «E credete che ci si possa andare per queste belle viottole, senza prender la strada maestra? dove c'è una polvere, una polvere! Tanto tempo che non piove!»
Tokens: E credete che ci si possa andare per queste belle viottole senza prender la strada maestra dove c'è una polvere una polvere Tanto tempo che non piove
Gold:
  [13,14,15] la strada maestra (collocation: the main road)
Predicted:
  [12,13,14,15] prender la strada maestra (idiom: take the main road) — MISS
  [19,20] una polvere una polvere (idiom: layer upon layer of dust) — MISS
  [22,23,24,25,26] Tanto tempo che non piove (idiom: long time no see - literally "it's been a long time since it rained") — MISS
Missed:
  [13,14,15] la strada maestra (collocation: the main road)

### it-019 (it)
Source: «Ebbene; prometti che non affronterai, che non provocherai nessuno, che ti lascerai guidar da me.»
Tokens: Ebbene prometti che non affronterai che non provocherai nessuno che ti lascerai guidar da me
Gold:
  [11,12,13,14] lascerai guidar da me (phrasal_construction: to let oneself be guided by (lasciarsi guidare da))
Predicted:
  [3,4] non affronterai (collocation: will not face) — MISS
Missed:
  [11,12,13,14] lascerai guidar da me (phrasal_construction: to let oneself be guided by (lasciarsi guidare da))

### fr-001 (fr)
Source: —Nous verrons bien, répondit Fix.
Tokens: Nous verrons bien répondit Fix
Gold: (none)
Predicted:
  [1,2] Nous verrons bien (idiom: we shall see) — MISS

### fr-002 (fr)
Source: Et ayant rencontré Fix, il ne put s'empêcher de le mettre au courant de la situation.
Tokens: Et ayant rencontré Fix il ne put s'empêcher de le mettre au courant de la situation
Gold:
  [10,11,12] mettre au courant (idiom: to inform; to bring up to date)
Predicted:
  [10,11,12] mettre au courant (idiom: to inform) — MATCH

### fr-003 (fr)
Source: «Ah! mon maître! mon maître!
Tokens: Ah mon maître mon maître
Gold: (none)
Predicted: (none)

### fr-007 (fr)
Source: «Est-ce que vraiment vous vous battriez pour lui?
Tokens: Est-ce que vraiment vous vous battriez pour lui
Gold:
  [0,1] Est-ce que (phrasal_construction: question marker (introduces a yes/no question))
Predicted: (none)
Missed:
  [0,1] Est-ce que (phrasal_construction: question marker (introduces a yes/no question))

### fr-008 (fr)
Source: C'était l'établissement de l'honorable Batulcar, sorte de Barnum américain, directeur d'une troupe de saltimbanques, jongleurs, clowns, acrobates, équilibristes, gymnastes, qui, suivant l'affiche, donnait ses dernières représentations avant de quitter l'empire du Soleil pour les États de l'Union.
Tokens: C'était l'établissement de l'honorable Batulcar sorte de Barnum américain directeur d'une troupe de saltimbanques jongleurs clowns acrobates équilibristes gymnastes qui suivant l'affiche donnait ses dernières représentations avant de quitter l'empire du Soleil pour les États de l'Union
Gold:
  [5,6] sorte de (collocation: kind of; sort of)
  [26,27] avant de (phrasal_construction: before (+ infinitive))
Predicted:
  [26,27] avant de (compound preposition: before) — MATCH
Missed:
  [5,6] sorte de (collocation: kind of; sort of)

### fr-010 (fr)
Source: Il avait commencé par se dire: «Quelle folie!» et maintenant il répétait: «Pourquoi pas, après tout? C'est une chance, peut-être la seule, et avec de tels abrutis!…»
Tokens: Il avait commencé par se dire Quelle folie et maintenant il répétait Pourquoi pas après tout C'est une chance peut-être la seule et avec de tels abrutis
Gold:
  [12,13] Pourquoi pas (idiom: why not)
  [14,15] après tout (idiom: after all)
Predicted:
  [3,4,5] par se dire (idiom: started by saying to himself/telling himself) — MISS
  [6,7] Quelle folie (idiom: What madness/How crazy) — MISS
  [13,14,15] Pourquoi pas après tout (idiom: Why not after all) — MISS
Missed:
  [12,13] Pourquoi pas (idiom: why not)
  [14,15] après tout (idiom: after all)

### fr-011 (fr)
Source: —Non, Sir Francis, cela était prévu.
Tokens: Non Sir Francis cela était prévu
Gold: (none)
Predicted: (none)

### fr-012 (fr)
Source: «Que l'on ne laisse pas baisser les feux, répondit Mr. Fogg. Au contraire. Que l'on charge les soupapes».
Tokens: Que l'on ne laisse pas baisser les feux répondit Mr Fogg Au contraire Que l'on charge les soupapes
Gold:
  [11,12] Au contraire (phrasal_construction: on the contrary)
Predicted:
  [11,12] Au contraire (collocation: on the contrary) — MATCH

### fr-014 (fr)
Source: Mr. Fogg laissa dire sans prononcer une parole. Passepartout, tout honteux, répétait que «ça n'en valait pas la peine»!
Tokens: Mr Fogg laissa dire sans prononcer une parole Passepartout tout honteux répétait que ça n'en valait pas la peine
Gold:
  [14,15,16,17,18] n'en valait pas la peine (idiom: it wasn't worth it (ne pas valoir la peine))
Predicted:
  [4,5,6,7] sans prononcer une parole (idiom: without saying a word) — MISS
  [14,15,16,17,18] n'en valait pas la peine (idiom: wasn't worth it) — MATCH

### fr-016 (fr)
Source: —Rien», répondit Passepartout en vidant encore une fois son verre.
Tokens: Rien répondit Passepartout en vidant encore une fois son verre
Gold:
  [5,6,7] encore une fois (collocation: once again)
Predicted:
  [5,6,7] encore une fois (collocation: once again) — MATCH

### fr-017 (fr)
Source: Il y avait plusieurs locomotives de grande vitesse en pression; mais, attendu les exigences du service, le train spécial ne put quitter la gare avant trois heures.
Tokens: Il y avait plusieurs locomotives de grande vitesse en pression mais attendu les exigences du service le train spécial ne put quitter la gare avant trois heures
Gold:
  [0,1,2] Il y avait (idiom: there was/there were)
  [5,6,7] de grande vitesse (collocation: high-speed)
  [8,9] en pression (collocation: under pressure; with steam up)
Predicted:
  [0,1,2] Il y avait (idiom: there were) — MATCH
  [8,9] en pression (collocation: under pressure) — MATCH
  [24,25,26] avant trois heures (collocation: before three o'clock) — MISS
Missed:
  [5,6,7] de grande vitesse (collocation: high-speed)

### fr-018 (fr)
Source: En ce moment, un personnage qui l'observait avec attention s'approcha de lui. C'était l'inspecteur Fix, qui le salua et lui dit:
Tokens: En ce moment un personnage qui l'observait avec attention s'approcha de lui C'était l'inspecteur Fix qui le salua et lui dit
Gold:
  [0,1,2] En ce moment (collocation: at this moment)
Predicted:
  [12,13] C'était (idiom: it was) — MISS
Missed:
  [0,1,2] En ce moment (collocation: at this moment)

### fr-021 (fr)
Source: —Avec notre train.»
Tokens: Avec notre train
Gold: (none)
Predicted: (none)

### fr-022 (fr)
Source: «Non! il n'y a pas moyen de passer! Le pont de Medicine-Bow est ébranlé et ne supporterait pas le poids du train.»
Tokens: Non il n'y a pas moyen de passer Le pont de Medicine-Bow est ébranlé et ne supporterait pas le poids du train
Gold:
  [2,3,4,5,6] n'y a pas moyen de (idiom: there is no way to)
Predicted:
  [0,1,2,3,4] Non il n'y a pas (idiom: there is no way) — MISS
  [2,3,4,5,6,7] il n'y a pas moyen de (idiom: there's no way to) — MISS
Missed:
  [2,3,4,5,6] n'y a pas moyen de (idiom: there is no way to)

### fr-023 (fr)
Source: On comprend bien que le mariage se fit quarante-huit heures plus tard, et Passepartout, superbe, resplendissant, éblouissant, y figura comme témoin de la jeune femme. Ne l'avait-il pas sauvée, et ne lui devait-on pas cet honneur?
Tokens: On comprend bien que le mariage se fit quarante-huit heures plus tard et Passepartout superbe resplendissant éblouissant y figura comme témoin de la jeune femme Ne l'avait-il pas sauvée et ne lui devait-on pas cet honneur
Gold:
  [10,11] plus tard (collocation: later)
Predicted:
  [25,26,27] Ne l'avait-il pas (idiom: Hadn't he) — MISS
Missed:
  [10,11] plus tard (collocation: later)

### fr-024 (fr)
Source: Le restaurant de l'hôtel était confortable. Mr. Fogg et Mrs. Aouda s'installèrent devant une table et furent abondamment servis dans des plats lilliputiens par des Nègres du plus beau noir.
Tokens: Le restaurant de l'hôtel était confortable Mr Fogg et Mrs Aouda s'installèrent devant une table et furent abondamment servis dans des plats lilliputiens par des Nègres du plus beau noir
Gold: (none)
Predicted: (none)

### fr-025 (fr)
Source: —Écumeur de mer!
Tokens: Écumeur de mer
Gold:
  [0,1,2] Écumeur de mer (idiom: pirate; sea rover)
Predicted: (none)
Missed:
  [0,1,2] Écumeur de mer (idiom: pirate; sea rover)

### fr-026 (fr)
Source: Phileas Fogg, aussi maître de lui que si cette condamnation ne l'eût pas concerné, n'avait pas même froncé le sourcil. Mais au moment où le greffier appelait une autre cause, il se leva et dit:
Tokens: Phileas Fogg aussi maître de lui que si cette condamnation ne l'eût pas concerné n'avait pas même froncé le sourcil Mais au moment où le greffier appelait une autre cause il se leva et dit
Gold:
  [17,18,19] froncé le sourcil (collocation: to frown (froncer le sourcil))
  [21,22,23] au moment où (phrasal_construction: at the moment when)
Predicted:
  [18,19] froncé le sourcil (idiom: knit/furrow one's brows) — MISS
  [21,22,23] au moment où (compound conjunction: when/at the moment when) — MATCH
Missed:
  [17,18,19] froncé le sourcil (collocation: to frown (froncer le sourcil))

### fr-027 (fr)
Source: De temps en temps on apercevait la côte à travers les brumes déchirées, mais pas un navire en vue. La Tankadère était seule à tenir la mer.
Tokens: De temps en temps on apercevait la côte à travers les brumes déchirées mais pas un navire en vue La Tankadère était seule à tenir la mer
Gold:
  [0,1,2,3] De temps en temps (idiom: from time to time)
  [8,9] à travers (phrasal_construction: through (compound preposition))
  [17,18] en vue (idiom: in sight)
Predicted:
  [0,1,2,3] De temps en temps (idiom: from time to time) — MATCH
  [8,9] à travers (compound preposition: across/through) — MATCH
  [17,18] en vue (collocation: in sight) — MATCH

### fr-028 (fr)
Source: —À bord des paquebots, reprit l'inspecteur, vous aviez l'habitude de faire votre whist?
Tokens: À bord des paquebots reprit l'inspecteur vous aviez l'habitude de faire votre whist
Gold:
  [0,1] À bord (phrasal_construction: on board (compound preposition))
  [7,8,9] aviez l'habitude de (idiom: used to; were accustomed to (avoir l'habitude de))
Predicted:
  [0,1] À bord (compound preposition: on board) — MATCH
Missed:
  [7,8,9] aviez l'habitude de (idiom: used to; were accustomed to (avoir l'habitude de))

### fr-029 (fr)
Source: Phileas Fogg comprit ce qui se passait dans l'esprit de Mrs. Aouda, et, pour la rassurer, il lui offrit, très froidement d'ailleurs, de la conduire à Hong-Kong, où elle demeurerait jusqu'à ce que cette affaire fût assoupie.
Tokens: Phileas Fogg comprit ce qui se passait dans l'esprit de Mrs Aouda et pour la rassurer il lui offrit très froidement d'ailleurs de la conduire à Hong-Kong où elle demeurerait jusqu'à ce que cette affaire fût assoupie
Gold:
  [30,31,32] jusqu'à ce que (phrasal_construction: until (subordinating conjunction))
Predicted:
  [5,6] se passait (idiom: was happening) — MISS
  [7,8,9] dans l'esprit de (idiom: in the mind of) — MISS
  [13,14] pour la (part of: pour la rassurer - collocation: to reassure her) — MISS
  [30,31,32] jusqu'à ce que (compound conjunction: until) — MATCH

### fr-006 (fr)
Source: À huit heures, Passepartout avait préparé le modeste sac qui contenait sa garde-robe et celle de son maître; puis, l'esprit encore troublé, il quitta sa chambre, dont il ferma soigneusement la porte, et il rejoignit Mr. Fogg.
Tokens: À huit heures Passepartout avait préparé le modeste sac qui contenait sa garde-robe et celle de son maître puis l'esprit encore troublé il quitta sa chambre dont il ferma soigneusement la porte et il rejoignit Mr Fogg
Gold: (none)
Predicted: (none)

### fr-009 (fr)
Source: La brise mollissait sensiblement, mais heureusement la Mer tombait avec elle. La goélette se couvrit de toile. Flèches, voiles d'étais, contre-foc, tout portait, et la mer écumait sous l'étrave.
Tokens: La brise mollissait sensiblement mais heureusement la Mer tombait avec elle La goélette se couvrit de toile Flèches voiles d'étais contre-foc tout portait et la mer écumait sous l'étrave
Gold: (none)
Predicted:
  [4,5] mais heureusement (collocation: but fortunately) — MISS
  [1,8] La brise tombe (idiom: the wind dies down) — MISS

### fr-032 (fr)
Source: En attendant l'arrivée du Mongolia, deux hommes se promenaient sur le quai au milieu de la foule d'indigènes et d'étrangers qui affluent dans cette ville, naguère une bourgade, à laquelle la grande oeuvre de M. de Lesseps assure un avenir considérable.
Tokens: En attendant l'arrivée du Mongolia deux hommes se promenaient sur le quai au milieu de la foule d'indigènes et d'étrangers qui affluent dans cette ville naguère une bourgade à laquelle la grande oeuvre de M de Lesseps assure un avenir considérable
Gold:
  [0,1] En attendant (phrasal_construction: while waiting; in the meantime)
  [12,13] au milieu (phrasal_construction: in the middle (compound preposition))
Predicted:
  [12,13,14] au milieu de (compound preposition: in the middle of) — MISS
Missed:
  [0,1] En attendant (phrasal_construction: while waiting; in the meantime)
  [12,13] au milieu (phrasal_construction: in the middle (compound preposition))

### fr-033 (fr)
Source: —C'est une plaisanterie!
Tokens: C'est une plaisanterie
Gold: (none)
Predicted: (none)

### fr-035 (fr)
Source: —Non, répondit Mr. Fogg.
Tokens: Non répondit Mr Fogg
Gold: (none)
Predicted: (none)

### fr-038 (fr)
Source: Phileas Fogg avait, «sans s'en douter», gagné un jour sur son itinéraire,—et cela uniquement parce qu'il avait fait le tour du monde en allant vers l'est, et il eût, au contraire, perdu ce jour en allant en sens inverse, soit vers l'ouest.
Tokens: Phileas Fogg avait sans s'en douter gagné un jour sur son itinéraire et cela uniquement parce qu'il avait fait le tour du monde en allant vers l'est et il eût au contraire perdu ce jour en allant en sens inverse soit vers l'ouest
Gold:
  [3,4,5] sans s'en douter (idiom: without suspecting/realizing)
  [19,20,21,22] le tour du monde (collocation: round the world; world tour)
  [30,31] au contraire (phrasal_construction: on the contrary)
Predicted:
  [3,4,5] sans s'en douter (idiom: without realizing it) — MATCH
  [19,20,21,22] fait le tour du monde (idiom: traveled around the world) — MATCH
  [30,31] au contraire (idiom: on the contrary) — MATCH

### fr-039 (fr)
Source: —Non, quand même vous me paieriez deux cents dollars!
Tokens: Non quand même vous me paieriez deux cents dollars
Gold:
  [1,2] quand même (idiom: even so; all the same)
Predicted:
  [1,2] quand même (idiom: even if/still) — MATCH

### fr-040 (fr)
Source: —Mais, au moins, qu'ils rendent les souliers!» s'écria Passepartout avec un mouvement de rage.
Tokens: Mais au moins qu'ils rendent les souliers s'écria Passepartout avec un mouvement de rage
Gold:
  [1,2] au moins (collocation: at least)
Predicted:
  [1,2] au moins (collocation: at least) — MATCH

### fr-036 (fr)
Source: «En voilà qui coûtent cher! murmura-t-il. Plus de mille livres chacun! Sans compter qu'ils me gênent!»
Tokens: En voilà qui coûtent cher murmura-t-il Plus de mille livres chacun Sans compter qu'ils me gênent
Gold:
  [3,4] coûtent cher (collocation: to cost dearly)
  [11,12] Sans compter (phrasal_construction: not to mention; without counting)
Predicted:
  [0,1] En voilà (idiom: well/well there) — MISS
  [11,12] Sans compter (idiom: not counting) — MATCH
Missed:
  [3,4] coûtent cher (collocation: to cost dearly)

### it-026 (it)
Source: «Lucia! v'ho trovata! vi trovo! siete proprio voi! siete viva!» esclamò Renzo, avanzandosi, tutto tremante.
Tokens: Lucia v'ho trovata vi trovo siete proprio voi siete viva esclamò Renzo avanzandosi tutto tremante
Gold: (none)
Predicted: (none)

### it-028 (it)
Source: «Ho inteso,» disse il garzone, andandosene.
Tokens: Ho inteso disse il garzone andandosene
Gold: (none)
Predicted: (none)

### it-029 (it)
Source: Il poeta, nauseato d'un simile schiamazzo, si chiude coi suoi pensieri e coi suoi libri, e medita.
Tokens: Il poeta nauseato d'un simile schiamazzo si chiude coi suoi pensieri e coi suoi libri e medita
Gold: (none)
Predicted: (none)

### it-030 (it)
Source: «Me lo promettete?» disse Renzo, con una voce e con un viso divenuto, tutt'a un tratto, più umano.
Tokens: Me lo promettete disse Renzo con una voce e con un viso divenuto tutt'a un tratto più umano
Gold:
  [13,14,15] tutt'a un tratto (idiom: all of a sudden)
Predicted:
  [13,14,15] tutt'a un tratto (idiom: all of a sudden) — MATCH

### it-035 (it)
Source: «Se lo sa! Anzi questo è quel che gli mette più il diavolo addosso.»
Tokens: Se lo sa Anzi questo è quel che gli mette più il diavolo addosso
Gold:
  [9,11,12,13] mette il diavolo addosso (idiom: drives someone mad; causes trouble)
Predicted:
  [8,9,10,11,12,13] gli mette più il diavolo addosso (idiom: drives him more crazy) — MISS
Missed:
  [9,11,12,13] mette il diavolo addosso (idiom: drives someone mad; causes trouble)

### it-039 (it)
Source: «Oh povera me! Ma perchè è andato via così all'improvviso?»
Tokens: Oh povera me Ma perchè è andato via così all'improvviso
Gold:
  [6,7] andato via (collocation: went away (andare via))
  [8,9] così all'improvviso (collocation: so suddenly)
Predicted:
  [8,9] così all'improvviso (idiom: so suddenly) — MATCH
Missed:
  [6,7] andato via (collocation: went away (andare via))

### it-040 (it)
Source: «Ma come sei conciato!»
Tokens: Ma come sei conciato
Gold: (none)
Predicted:
  [0,1] Ma come (idiom: But how/What's with) — MISS
  [1,3] come conciato (idiom: how you look) — MISS

### it-043 (it)
Source: Così detto, si mosse; e don Abbondio gli andò dietro.
Tokens: Così detto si mosse e don Abbondio gli andò dietro
Gold:
  [0,1] Così detto (phrasal_construction: having said that; with that said)
Predicted:
  [5,6] don Abbondio (idiom: a fictional character representing a timid priest who avoids conflict, now used to describe someone who is evasive or cowardly) — MISS
  [7,8,9] gli andò dietro (idiom: followed him/went after him) — MISS
Missed:
  [0,1] Così detto (phrasal_construction: having said that; with that said)

### it-037 (it)
Source: «Bene, benissimo,» disse il conte Attilio, al quale parve cosa molto garbata il far decidere un punto di cavalleria da un cappuccino; mentre il podestà, più infervorato di cuore nella questione, si chetava a stento, e con un certo viso, che pareva volesse dire: ragazzate.
Tokens: Bene benissimo disse il conte Attilio al quale parve cosa molto garbata il far decidere un punto di cavalleria da un cappuccino mentre il podestà più infervorato di cuore nella questione si chetava a stento e con un certo viso che pareva volesse dire ragazzate
Gold:
  [33,34] a stento (collocation: barely; with difficulty)
Predicted:
  [0,1] Bene benissimo (collocation: very well/all right) — MISS
  [9,10] cosa molto (fixed collocation: very much thing/matter) — MISS
  [19,20,21] da un cappuccino (idiom: from a cappuccino/little cappuccino, fixed phrase referring to a type of monk or small cappuccino) — MISS
  [0,1] Bene benissimo (collocation: very well) — MISS
  [9,10,20,21] cosa molto...da un cappuccino (NOT an idiom) — MISS
  [33,34] a stento (idiom: with difficulty/barely) — MATCH
  [0,1] Bene benissimo (collocation: very well) — MISS
  [33,34] a stento (idiom: with difficulty) — MATCH

### de-002 (de)
Source: Release date: August 21, 2007 [eBook #22367] Most recently updated: December 29, 2017
Tokens: Release date August 21 2007 eBook 22367 Most recently updated December 29 2017
Gold: (none)
Predicted: (none)

### de-009 (de)
Source: Credits: Produced by Jana Srna, Alexander Bauer and the Online Distributed Proofreading Team at http://www.pgdp.net
Tokens: Credits Produced by Jana Srna Alexander Bauer and the Online Distributed Proofreading Team at http www pgdp net
Gold: (none)
Predicted: (none)

### es-050 (es)
Source: dirección, f., direction; destination; address; con — a, 65, 16, 85, 29, 124, 2, etc., towards, in the direction of.
Tokens: dirección f direction destination address con a 65 16 85 29 124 2 etc towards in the direction of
Gold: (none)
Predicted: (none)

### es-049 (es)
Source: sentado, da, adj., seated, sitting, 35, 15, etc.
Tokens: sentado da adj seated sitting 35 15 etc
Gold: (none)
Predicted: (none)

### es-045 (es)
Source: despegar, v. a., to part, to open, (of the lips), 62, 20.
Tokens: despegar v a to part to open of the lips 62 20
Gold: (none)
Predicted: (none)

### es-039 (es)
Source: almuerzo, m., breakfast, luncheon, 81, 1; see note to 8, 5.
Tokens: almuerzo m breakfast luncheon 81 1 see note to 8 5
Gold: (none)
Predicted: (none)

### nl-oo-008 (nl)
Source: 'Ja,' zei Michiel aarzelend.
Tokens: Ja zei Michiel aarzelend
Gold: (none)
Predicted: (none)