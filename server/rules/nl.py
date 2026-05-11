from itertools import count

import simplemma
import spacy

from schemas import Group

_PERFECT_AUX_LEMMAS = {"hebben", "zijn"}
_MODAL_LEMMAS = {"kunnen", "moeten", "willen", "mogen", "zullen", "moeten", "mocht", "kon", "wil", "mag", "zal", "zou"}
_REFLEXIVE_PRONOUNS = {"zich", "me", "je", "ons", "jullie", "hun"}


def _dutch_tense_label(token: spacy.tokens.Token, group_type: str) -> str:
    """Map Dutch verb morphology to tense label."""
    verb_form = token.morph.get("VerbForm", [])
    tense = token.morph.get("Tense", [])
    mood = token.morph.get("Mood", [])

    if group_type == "perfect":
        return "voltooid verleden tijd"
    elif group_type == "future":
        return "toekomende tijd"
    elif group_type == "passive":
        return "passief"
    elif group_type == "separable":
        if "Part" in verb_form:
            return "voltooid deelwoord"
        return "onvoltooid tegenwoordige tijd"
    elif "Part" in verb_form:
        return "voltooid deelwoord"
    elif "Pres" in tense:
        return "onvoltooid tegenwoordige tijd"
    elif "Past" in tense:
        return "onvoltooid verleden tijd"
    return "onvoltooid tegenwoordige tijd"


def _detect_modal(doc: spacy.tokens.Doc, indices: list[int]) -> str | None:
    """Detect if group involves modal verb."""
    for i in indices:
        if doc[i].lemma_ in _MODAL_LEMMAS:
            return doc[i].lemma_
    return None


def _detect_reflexive(doc: spacy.tokens.Doc, indices: list[int]) -> bool:
    """Detect if group involves reflexive pronoun."""
    for i in indices:
        if doc[i].text.lower() in _REFLEXIVE_PRONOUNS:
            return True
    return False

# Dutch unaccusative / movement / change-of-state verbs that legitimately take
# `zijn` as perfect auxiliary. For any other verb, `zijn + Part` is either a
# stative passive (e.g. 'De brief is bezorgd') or an adjectival construction
# (e.g. 'Hij is verloren', 'De winkel is gesloten'), neither of which we want
# to bracket as a perfect. Curated rather than parser-guessed (design §9).
_ZIJN_PERFECT_VERBS: frozenset[str] = frozenset({
    # movement (directed)
    "gaan", "komen", "aankomen", "arriveren", "vertrekken", "weggaan",
    "binnenkomen", "binnengaan", "uitgaan", "terugkomen", "terugkeren",
    "verhuizen", "emigreren", "immigreren",
    # movement (manner — perfect with zijn when destination/path is implied)
    "lopen", "rennen", "fietsen", "zwemmen", "klimmen", "vluchten",
    "vallen", "springen", "stijgen", "dalen", "varen", "vliegen", "rijden",
    "reizen", "schaatsen", "wandelen", "vergaan", "zinken",
    # change of state / appearance
    "worden", "sterven", "overlijden", "omkomen", "verongelukken",
    "ontstaan", "verschijnen", "verdwijnen", "gebeuren", "ontsnappen",
    "slagen", "mislukken", "lukken", "groeien", "ontwaken",
    "smelten", "bevriezen", "herstellen",
    # position / continuation
    "blijven", "opstaan",
    # begin / end
    "beginnen", "stoppen", "ophouden", "eindigen",
})


def _make_id(counter: count) -> str:
    return f"g{next(counter)}"


def _verb_lemma(token: spacy.tokens.Token) -> str:
    """Return a Dutch verb infinitive, falling back to simplemma when spaCy's
    lemmatizer leaves a finite/participle form unchanged.

    spaCy nl_core_news_lg's lemmatizer occasionally fails on common forms
    (e.g. 'zet' → 'zet', 'verstuurd' → 'verstuurd'). Dutch infinitives end
    in '-en' or '-n', so we trust spaCy when its output already matches that
    shape and otherwise consult simplemma.
    """
    sp = token.lemma_
    if sp.endswith(("en", "n")):
        return sp
    return simplemma.lemmatize(token.text, lang="nl")


def perfect_aux_participle(doc: spacy.tokens.Doc) -> list[tuple[Group, list[int]]]:
    """Detect Dutch perfect tense: AUX (hebben/zijn) governing a past participle VERB.

    spaCy nl_core_news_lg dependency structure: the AUX token's head IS the
    participle VERB (dep=aux, head=<participle>). The participle itself is the
    ROOT (head of itself). So we iterate from the AUX side.
    """
    counter = count(1)
    out: list[tuple[Group, list[int]]] = []
    for tok in doc:
        # POS tag is unreliable on long sentences (occasionally tags the aux
        # as VERB instead of AUX); rely on dep label + lemma instead.
        if tok.dep_ != "aux":
            continue
        if tok.lemma_ not in _PERFECT_AUX_LEMMAS:
            continue
        # The head of the AUX is the participle VERB.
        head = tok.head
        if head is tok:
            continue
        if head.pos_ != "VERB":
            continue
        if head.morph.get("VerbForm") != ["Part"]:
            continue
        if tok.sent.start != head.sent.start:
            continue
        # `zijn` perfect only applies to a closed list of unaccusative verbs.
        # Otherwise `zijn + Part` is stative-passive or adjectival — suppress.
        if tok.lemma_ == "zijn" and _verb_lemma(head) not in _ZIJN_PERFECT_VERBS:
            continue
        a, b = sorted((tok.i, head.i))
        idxs = [a, b]
        surface = f"{doc[a].text} {doc[b].text}"
        group = Group(
            id=_make_id(counter),
            type="perfect",
            head=head.text,
            lemma=_verb_lemma(head),
            surface=surface,
            tense=_dutch_tense_label(head, "perfect"),
            modal=_detect_modal(doc, idxs),
            reflexive=_detect_reflexive(doc, idxs),
        )
        out.append((group, idxs))
    return out


def passive_aux_participle(doc: spacy.tokens.Doc) -> list[tuple[Group, list[int]]]:
    """Detect Dutch passive voice: AUX (worden) governing a past participle VERB.

    spaCy nl_core_news_lg uses dep_='aux:pass' for the passive auxiliary worden.
    The AUX token's head IS the participle VERB (ROOT).
    """
    counter = count(1)
    out: list[tuple[Group, list[int]]] = []
    for tok in doc:
        if tok.dep_ != "aux:pass":
            continue
        if tok.lemma_ != "worden":
            continue
        head = tok.head
        if head is tok or head.pos_ != "VERB":
            continue
        if head.morph.get("VerbForm") != ["Part"]:
            continue
        if tok.sent.start != head.sent.start:
            continue
        a, b = sorted((tok.i, head.i))
        surface = f"{doc[a].text} {doc[b].text}"
        idxs = [a, b]
        out.append(
            (
                Group(
                    id=_make_id(counter),
                    type="passive",
                    head=head.text,
                    lemma=_verb_lemma(head),
                    surface=surface,
                    tense=_dutch_tense_label(head, "passive"),
                    modal=_detect_modal(doc, idxs),
                    reflexive=_detect_reflexive(doc, idxs),
                ),
                idxs,
            )
        )
    return out


def future_aux_infinitive(doc: spacy.tokens.Doc) -> list[tuple[Group, list[int]]]:
    """Detect Dutch periphrastic future/conditional: AUX (zullen) governing
    an infinitive VERB. Covers `zal komen`, `zou bepalen`, etc.

    Optionally includes xcomp complement (e.g., 'zou willen weten') and/or
    additional auxiliaries (e.g., 'zouden kunnen doen').
    """
    counter = count(1)
    out: list[tuple[Group, list[int]]] = []
    for tok in doc:
        if tok.dep_ != "aux":
            continue
        if tok.lemma_ != "zullen":
            continue
        head = tok.head
        if head is tok or head.pos_ != "VERB":
            continue
        if head.morph.get("VerbForm") != ["Inf"]:
            continue
        if tok.sent.start != head.sent.start:
            continue

        # Collect all auxiliaries that govern this verb (siblings with dep=aux)
        auxiliaries = [tok]
        for sibling in head.children:
            if sibling.dep_ == "aux" and sibling != tok and sibling.pos_ in {"AUX", "VERB"}:
                auxiliaries.append(sibling)

        # Find xcomp child (e.g., 'weten' in 'zou willen weten')
        xcomp_children = [c for c in head.children if c.dep_ == "xcomp" and c.pos_ == "VERB"]
        if xcomp_children:
            # Include xcomp + any other auxiliaries
            for xc in xcomp_children:
                all_tokens = [tok, head, xc] + [a for a in auxiliaries if a != tok]
                all_idxs = sorted([t.i for t in all_tokens])
                surface = " ".join(doc[i].text for i in all_idxs)
                idxs = all_idxs
                out.append(
                    (
                        Group(
                            id=_make_id(counter),
                            type="future",
                            head=xc.text,
                            lemma=_verb_lemma(head),
                            surface=surface,
                            tense=_dutch_tense_label(head, "future"),
                            modal=_detect_modal(doc, idxs),
                            reflexive=_detect_reflexive(doc, idxs),
                        ),
                        idxs,
                    )
                )
        else:
            # No xcomp: include zullen + any other auxiliaries + verb
            all_tokens = [tok, head] + [a for a in auxiliaries if a != tok]
            all_idxs = sorted([t.i for t in all_tokens])
            surface = " ".join(doc[i].text for i in all_idxs)
            idxs = all_idxs
            out.append(
                (
                    Group(
                        id=_make_id(counter),
                        type="future",
                        head=head.text,
                        lemma=_verb_lemma(head),
                        surface=surface,
                        tense=_dutch_tense_label(head, "future"),
                        modal=_detect_modal(doc, idxs),
                        reflexive=_detect_reflexive(doc, idxs),
                    ),
                    idxs,
                )
            )
    return out


_PRT_DEP = "compound:prt"  # dep label spaCy nl_core_news_lg uses for separable verb particles


def separable_verb_contiguous(doc: spacy.tokens.Doc) -> list[tuple[Group, list[int]]]:
    """Detect Dutch separable verbs via compound:prt dependency relation.

    e.g. 'Hij zet aan.' (contiguous) or 'belde ... op' (discontinuous).
    """
    counter = count(1)
    out: list[tuple[Group, list[int]]] = []
    for tok in doc:
        if tok.dep_ != _PRT_DEP:
            continue
        head = tok.head
        if head.pos_ not in {"VERB", "AUX"}:
            continue
        a, b = sorted((head.i, tok.i))
        # Collect all tokens between verb and particle for surface form.
        surface_tokens = [t.text for t in doc[a : b + 1]]
        surface = " ".join(surface_tokens)
        # Reconstruct dictionary lemma: particle prefix + verb lemma.
        # Particle is always tok; head is always the verb.
        prt = tok.text.lower()
        lemma = prt + _verb_lemma(head)
        idxs = [a, b]
        out.append(
            (
                Group(
                    id=_make_id(counter),
                    type="separable",
                    head=head.text,
                    lemma=lemma,
                    surface=surface,
                    tense=_dutch_tense_label(head, "separable"),
                    modal=_detect_modal(doc, idxs),
                    reflexive=_detect_reflexive(doc, idxs),
                ),
                idxs,
            )
        )
    return out


def future_passive_aux_infinitive(doc: spacy.tokens.Doc) -> list[tuple[Group, list[int]]]:
    """Detect Dutch periphrastic future passive: 'zullen' + 'worden' + past participle.

    e.g. 'zal worden opgebeld' — future aux + passive aux + participle.

    spaCy parse: "zal" is aux to "opgebeld", "worden" is aux:pass to "opgebeld".
    """
    counter = count(1)
    out: list[tuple[Group, list[int]]] = []
    for tok in doc:
        if tok.dep_ != "aux":
            continue
        if tok.lemma_ != "zullen":
            continue
        head = tok.head
        # head must be a past participle (VERB, Part)
        if head.pos_ != "VERB":
            continue
        if head.morph.get("VerbForm") != ["Part"]:
            continue
        # Find 'worden' as passive auxiliary to this participle
        worden = None
        for child in head.children:
            if child.dep_ == "aux:pass" and child.lemma_ == "worden":
                worden = child
                break
        if not worden:
            continue
        # Build the group: zullen + worden + participle
        a, b, c = sorted((tok.i, worden.i, head.i))
        surface = " ".join(t.text for t in doc[a : c + 1])
        idxs = [a, b, c]
        out.append(
            (
                Group(
                    id=_make_id(counter),
                    type="future",
                    head=head.text,
                    lemma=_verb_lemma(head),
                    surface=surface,
                    tense="passief_toekomst",
                    modal=_detect_modal(doc, idxs),
                    reflexive=_detect_reflexive(doc, idxs),
                ),
                idxs,
            )
        )
    return out


def reflexive_verb(doc: spacy.tokens.Doc) -> list[tuple[Group, list[int]]]:
    """Detect Dutch reflexive verbs: verb + reflexive pronoun (zich, me, je, etc.).

    e.g., 'herinnert zich', 'meldt zich aan', 'voelt zich ziek'.
    """
    counter = count(1)
    out: list[tuple[Group, list[int]]] = []
    for tok in doc:
        if tok.pos_ != "VERB":
            continue
        if tok.dep_ == "ROOT":
            # Find reflexive pronoun as child
            for child in tok.children:
                if child.dep_ == "expl:pv" and child.text.lower() in {"zich", "me", "je", "ons", "jullie"}:
                    a, b = sorted((tok.i, child.i))
                    surface = f"{tok.text} {child.text}"
                    idxs = [a, b]
                    out.append(
                        (
                            Group(
                                id=_make_id(counter),
                                type="reflexive",
                                head=tok.text,
                                lemma=_verb_lemma(tok),
                                surface=surface,
                                tense=_dutch_tense_label(tok, "reflexive"),
                                modal=None,
                                reflexive=True,
                            ),
                            idxs,
                        )
                    )
                    break
    return out


RULES_NL = [
    perfect_aux_participle,
    passive_aux_participle,
    future_aux_infinitive,
    future_passive_aux_infinitive,
    separable_verb_contiguous,
    reflexive_verb,
]
