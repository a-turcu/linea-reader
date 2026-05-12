from itertools import count

import simplemma
import spacy

from schemas import Group

_ESSERE_LEMMAS = {"essere"}
_AVERE_LEMMAS = {"avere"}
_MODAL_LEMMAS = {
    "potere", "dovere", "sapere", "volere",
    "potrei", "dovrei", "saprei", "vorrei",
    "potuto", "dovuto", "saputo", "voluto",
    "poteva", "doveva", "sapeva", "voleva",
    "potevo", "dovevo", "sapevo", "volevo",
    "posso", "devi", "può", "dobbiamo", "potete", "possono",
    "voglio", "vuoi", "vuole", "vogliamo", "volete", "vogliono",
    "volevo", "volevi", "volevamo", "volevate", "volevano",
    "potrei", "potresti", "potrebbe", "potremmo", "potreste", "potrebbero",
}
_STARE_LEMMAS = {
    "stare",
    "sto", "stai", "sta", "stiamo", "state", "stanno",
    "stavo", "stavi", "stava", "stavamo", "stavate", "stavano",
    "starò", "starai", "starà", "staremo", "starete", "staranno",
    "starei", "staresti", "starebbe", "staremmo", "stareste", "starebbero",
    "stia", "stiate", "stiano",
    "stessi", "stesse", "stessimo", "steste", "stessero",
    "andare",
    "vado", "vai", "va", "andiamo", "andate", "vanno",
    "andavo", "andavi", "andava", "andavamo", "andavate", "andavano",
    "andrò", "andrai", "andrà", "andremo", "andrete", "andranno",
    "andrei", "andresti", "andrebbe", "andremmo", "andreste", "andrebbero",
    "vada", "andiamo", "andiate", "vadano",
    "andassi", "andassi", "andasse", "andassimo", "andaste", "andassero",
}
_REFLEXIVE_PRONOUNS = {
    "mi", "ti", "si", "ci", "vi",
}


def _italian_tense_label(token: spacy.tokens.Token, group_type: str) -> str:
    tense = token.morph.get("Tense") or []

    if group_type == "perfect":
        return "passato prossimo"
    elif group_type == "passive":
        return "voce passiva"
    elif group_type == "future":
        if "Fut" in tense:
            return "futuro semplice"
        return "futuro"
    elif group_type == "modal":
        if "Imp" in tense:
            return "imperfetto"
        return "presente"
    elif group_type == "progressive":
        if "Imp" in tense:
            return "imperfetto progressivo"
        return "presente progressivo"
    elif group_type == "reflexive":
        return "passato prossimo"
    return "presente"


def _detect_reflexive(doc: spacy.tokens.Doc, indices: list[int]) -> bool:
    for i in indices:
        if doc[i].text.lower() in _REFLEXIVE_PRONOUNS:
            return True
    return False


def _make_id(counter: count) -> str:
    return f"g{next(counter)}"


def _verb_lemma(token: spacy.tokens.Token) -> str:
    special = {
        "stato": "essere",
        "scritto": "scrivere",
        "scritta": "scrivere",
    }.get(token.text.lower())
    if special:
        return special
    sp = token.lemma_
    if sp.endswith(("are", "ere", "ire", "urre")):
        return sp
    lm = simplemma.lemmatize(token.text, lang="it")
    if lm.endswith(("are", "ere", "ire", "urre")):
        return lm
    if sp.endswith("o") and not " " in sp:
        return sp
    if lm.endswith("o") and not " " in lm:
        return lm
    if sp != token.text and sp.endswith("o") and not " " in sp:
        return sp
    return sp


def _all_aux_chain(token: spacy.tokens.Token) -> list[spacy.tokens.Token]:
    chain = []
    current = token
    while True:
        found = False
        for child in current.children:
            if child.pos_ == "AUX" and child.dep_ in {"aux", "aux:pass", "aux:tense"}:
                chain.append(child)
                current = child
                found = True
                break
        if not found:
            break
    chain.reverse()
    chain.append(token)
    return chain


def perfect_aux_participle(doc: spacy.tokens.Doc) -> list[tuple[Group, list[int]]]:
    counter = count(1)
    out: list[tuple[Group, list[int]]] = []
    for tok in doc:
        if tok.dep_ not in {"aux", "aux:tense"}:
            continue
        if tok.lemma_ not in _ESSERE_LEMMAS | _AVERE_LEMMAS:
            continue
        head = tok.head
        if head is tok or head.pos_ != "VERB":
            continue
        if head.morph.get("VerbForm") != ["Part"]:
            continue
        if tok.sent.start != head.sent.start:
            continue

        all_tokens = _all_aux_chain(head)
        all_idxs = sorted([t.i for t in all_tokens])
        surface = " ".join(doc[i].text for i in all_idxs)

        out.append(
            (
                Group(
                    id=_make_id(counter),
                    type="perfect",
                    head=head.text,
                    lemma=_verb_lemma(head),
                    surface=surface,
                    tense=_italian_tense_label(head, "perfect"),
                    modal=None,
                    reflexive=_detect_reflexive(doc, all_idxs),
                ),
                all_idxs,
            )
        )
    return out


def passive_aux_participle(doc: spacy.tokens.Doc) -> list[tuple[Group, list[int]]]:
    counter = count(1)
    out: list[tuple[Group, list[int]]] = []
    for tok in doc:
        if tok.dep_ != "aux:pass":
            continue
        if tok.lemma_ not in _ESSERE_LEMMAS:
            continue
        head = tok.head
        if head is tok or head.pos_ != "VERB":
            continue
        if head.morph.get("VerbForm") != ["Part"]:
            continue
        if tok.sent.start != head.sent.start:
            continue

        subject = None
        for child in head.children:
            if child.dep_ == "nsubj:pass":
                subject = child
                break
        if subject is None:
            continue

        all_tokens = _all_aux_chain(head)
        all_idxs = sorted([t.i for t in all_tokens])
        surface = " ".join(doc[i].text for i in all_idxs)

        out.append(
            (
                Group(
                    id=_make_id(counter),
                    type="passive",
                    head=head.text,
                    lemma=_verb_lemma(head),
                    surface=surface,
                    tense=_italian_tense_label(head, "passive"),
                    modal=None,
                    reflexive=False,
                ),
                all_idxs,
            )
        )
    return out


def future_ir_a_infinitive(doc: spacy.tokens.Doc) -> list[tuple[Group, list[int]]]:
    counter = count(1)
    out: list[tuple[Group, list[int]]] = []

    for infinitive in doc:
        if infinitive.pos_ != "VERB" or infinitive.morph.get("VerbForm") != ["Inf"]:
            continue

        marker = None
        for child in infinitive.children:
            if child.pos_ == "ADP" and child.dep_ == "mark":
                marker = child
                break
        if marker is None:
            continue

        finite = None
        current = marker
        while True:
            head = current.head
            if head is current or head is None:
                break
            if head.pos_ == "VERB" and head.morph.get("VerbForm") == ["Fin"]:
                finite = head
                break
            if head.pos_ == "PUNCT":
                break
            current = head

        if finite is None:
            continue

        lm = finite.lemma_.lower()
        if lm not in _STARE_LEMMAS:
            continue

        all_tokens = [finite, marker, infinitive]
        all_idxs = sorted([t.i for t in all_tokens])
        surface = " ".join(doc[i].text for i in all_idxs)

        out.append(
            (
                Group(
                    id=_make_id(counter),
                    type="future",
                    head=infinitive.text,
                    lemma=_verb_lemma(infinitive),
                    surface=surface,
                    tense=_italian_tense_label(finite, "future"),
                    modal=None,
                    reflexive=False,
                ),
                all_idxs,
            )
        )
    return out


def modal_infinitive(doc: spacy.tokens.Doc) -> list[tuple[Group, list[int]]]:
    counter = count(1)
    out: list[tuple[Group, list[int]]] = []

    for tok in doc:
        if tok.pos_ != "VERB" or tok.morph.get("VerbForm") != ["Inf"]:
            continue
        for child in tok.children:
            if child.pos_ in {"AUX", "VERB"} and child.dep_ == "aux":
                lm = child.lemma_.lower()
                if lm not in _MODAL_LEMMAS:
                    continue

                all_tokens = [child, tok]
                for c2 in child.children:
                    if c2.pos_ == "AUX" and c2.dep_ == "aux" and c2.morph.get("VerbForm") == ["Fin"]:
                        all_tokens.append(c2)
                all_tokens.sort(key=lambda t: t.i)
                all_idxs = [t.i for t in all_tokens]
                surface = " ".join(doc[i].text for i in all_idxs)

                out.append(
                    (
                        Group(
                            id=_make_id(counter),
                            type="modal",
                            head=tok.text,
                            lemma=_verb_lemma(tok),
                            surface=surface,
                            tense=_italian_tense_label(child, "modal"),
                            modal=lm,
                            reflexive=False,
                        ),
                        all_idxs,
                    )
                )
                break
    return out


def progressive_stare_gerund(doc: spacy.tokens.Doc) -> list[tuple[Group, list[int]]]:
    counter = count(1)
    out: list[tuple[Group, list[int]]] = []

    for gerund in doc:
        if gerund.pos_ != "VERB" or gerund.morph.get("VerbForm") != ["Ger"]:
            continue

        finite_aux = None
        aux_tokens = []
        for child in gerund.children:
            if child.pos_ in {"AUX", "VERB"} and child.dep_ == "aux":
                lm = child.lemma_.lower()
                if lm in _STARE_LEMMAS:
                    aux_tokens.append(child)
                    finite_aux = child

        if not aux_tokens or finite_aux is None:
            continue

        if gerund.sent.start != finite_aux.sent.start:
            continue

        all_tokens = list(aux_tokens) + [gerund]
        all_idxs = sorted([t.i for t in all_tokens])
        surface = " ".join(doc[i].text for i in all_idxs)

        out.append(
            (
                Group(
                    id=_make_id(counter),
                    type="progressive",
                    head=gerund.text,
                    lemma=_verb_lemma(gerund),
                    surface=surface,
                    tense=_italian_tense_label(finite_aux, "progressive"),
                    modal=None,
                    reflexive=False,
                ),
                all_idxs,
            )
        )
    return out


def reflexive_verb(doc: spacy.tokens.Doc) -> list[tuple[Group, list[int]]]:
    counter = count(1)
    out: list[tuple[Group, list[int]]] = []
    for tok in doc:
        if tok.pos_ != "VERB":
            continue
        if tok.morph.get("VerbForm") != ["Part"]:
            continue

        reflexive_child = None
        for child in tok.children:
            if child.pos_ == "PRON" and child.text.lower() in _REFLEXIVE_PRONOUNS:
                reflexive_child = child
                break

        if reflexive_child is None:
            continue

        if tok.sent.start != reflexive_child.sent.start:
            continue

        all_tokens = [tok, reflexive_child]
        for child in tok.children:
            if child.pos_ == "AUX" and child.dep_ in {"aux", "aux:tense"}:
                all_tokens.append(child)
        all_tokens.sort(key=lambda t: t.i)
        all_idxs = [t.i for t in all_tokens]
        surface = " ".join(doc[i].text for i in all_idxs)

        out.append(
            (
                Group(
                    id=_make_id(counter),
                    type="reflexive",
                    head=tok.text,
                    lemma=_verb_lemma(tok),
                    surface=surface,
                    tense=_italian_tense_label(tok, "reflexive"),
                    modal=None,
                    reflexive=True,
                ),
                all_idxs,
            )
        )
    return out


RULES_IT = [
    passive_aux_participle,
    perfect_aux_participle,
    future_ir_a_infinitive,
    modal_infinitive,
    progressive_stare_gerund,
    reflexive_verb,
]
