from itertools import count

import spacy

from schemas import Group

_PERFECT_AUX_LEMMAS = {"hebben", "zijn"}


def _make_id(counter: count) -> str:
    return f"g{next(counter)}"


def perfect_aux_participle(doc: spacy.tokens.Doc) -> list[tuple[Group, list[int]]]:
    """Detect Dutch perfect tense: AUX (hebben/zijn) governing a past participle VERB.

    spaCy nl_core_news_lg dependency structure: the AUX token's head IS the
    participle VERB (dep=aux, head=<participle>). The participle itself is the
    ROOT (head of itself). So we iterate from the AUX side.
    """
    counter = count(1)
    out: list[tuple[Group, list[int]]] = []
    for tok in doc:
        if tok.pos_ != "AUX":
            continue
        if tok.lemma_ not in _PERFECT_AUX_LEMMAS:
            continue
        if tok.dep_ != "aux":
            continue
        # The head of the AUX is the participle VERB.
        head = tok.head
        if head is tok:
            continue
        if head.pos_ != "VERB":
            continue
        if head.morph.get("VerbForm") != ["Part"]:
            continue
        # Skip passive (worden); covered by passive rule.
        if tok.lemma_ == "worden":
            continue
        a, b = sorted((tok.i, head.i))
        if b - a > 6:
            continue
        idxs = [a, b]
        surface = doc[a:b + 1].text
        group = Group(
            id=_make_id(counter),
            type="perfect",
            head=head.text,
            lemma=head.lemma_,
            surface=surface,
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
        if tok.pos_ != "AUX":
            continue
        if tok.lemma_ != "worden":
            continue
        if tok.dep_ != "aux:pass":
            continue
        head = tok.head
        if head is tok or head.pos_ != "VERB":
            continue
        if head.morph.get("VerbForm") != ["Part"]:
            continue
        a, b = sorted((tok.i, head.i))
        if b - a > 6:
            continue
        surface = doc[a:b + 1].text
        out.append(
            (
                Group(
                    id=_make_id(counter),
                    type="passive",
                    head=head.text,
                    lemma=head.lemma_,
                    surface=surface,
                ),
                [a, b],
            )
        )
    return out


_PRT_DEP = "compound:prt"  # dep label spaCy nl_core_news_lg uses for separable verb particles


def separable_verb_contiguous(doc: spacy.tokens.Doc) -> list[tuple[Group, list[int]]]:
    """Detect Dutch separable verbs where the particle is directly adjacent to the verb.

    e.g. 'Hij zet aan.' — 'zet' (VERB, ROOT) and 'aan' (compound:prt, head=zet)
    are contiguous (distance == 1). Discontinuous cases (intervening objects) are
    deferred to v2.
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
        # Contiguous only — discontinuous deferred for v1.
        if b - a != 1:
            continue
        surface = doc[a : b + 1].text
        # Reconstruct dictionary lemma: particle prefix + verb lemma.
        # Particle is always tok; head is always the verb.
        prt = tok.text.lower()
        lemma = prt + head.lemma_
        out.append(
            (
                Group(
                    id=_make_id(counter),
                    type="separable",
                    head=head.text,
                    lemma=lemma,
                    surface=surface,
                ),
                [a, b],
            )
        )
    return out


RULES_NL = [perfect_aux_participle, passive_aux_participle, separable_verb_contiguous]
