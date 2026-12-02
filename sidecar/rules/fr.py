from itertools import count

import simplemma
import spacy

from schemas import Group

_ETRE_LEMMAS = {"être"}
_AVOIR_LEMMAS = {"avoir"}
_MODAL_LEMMAS = {
    "pouvoir", "devoir", "savoir", "vouloir",
    "peux", "dois", "sais", "veux",
    "pouvais", "devais", "savais", "voulais",
    "pourrai", "devrai", "saurai", "voudrai",
    "pu", "dû", "su", "voulu",
}
_REFLEXIVE_PRONOUNS = {"me", "te", "se", "nous", "vous", "m'", "t'", "s'"}


def _french_tense_label(token: spacy.tokens.Token, group_type: str) -> str:
    tense = token.morph.get("Tense", [])

    if group_type == "perfect":
        return "passé composé"
    elif group_type == "passive":
        return "voix passive"
    elif group_type == "future":
        if "Fut" in tense:
            return "futur simple"
        return "futur"
    elif group_type == "modal":
        if "Imp" in tense:
            return "imparfait"
        return "présent"
    elif group_type == "reflexive":
        return "passé composé"
    return "présent"


def _detect_reflexive(doc: spacy.tokens.Doc, indices: list[int]) -> bool:
    for i in indices:
        if doc[i].text.lower() in _REFLEXIVE_PRONOUNS:
            return True
    return False


def _make_id(counter: count) -> str:
    return f"g{next(counter)}"


def _verb_lemma(token: spacy.tokens.Token) -> str:
    sp = token.lemma_
    if sp.endswith(("er", "ir", "re", "oir")):
        return sp
    return simplemma.lemmatize(token.text, lang="fr")


def _all_aux_chain(token: spacy.tokens.Token) -> list[spacy.tokens.Token]:
    """Walk up from the participle through auxiliaries to the root verb."""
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
    """Detect French passé composé: AUX (avoir/être) + past participle.

    French passé composé uses avoir or être. In fr_core_news_lg, the participle
    is ROOT and auxiliaries are its children (children-of-children for chain).
    Also handles être + participle for intransitive verbs (je suis allé).
    """
    counter = count(1)
    out: list[tuple[Group, list[int]]] = []
    for tok in doc:
        if tok.dep_ not in {"aux:tense", "aux:pass"}:
            continue
        if tok.lemma_ not in _ETRE_LEMMAS | _AVOIR_LEMMAS:
            continue
        head = tok.head
        if head == tok or head.pos_ != "VERB":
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
                    tense=_french_tense_label(head, "perfect"),
                    modal=None,
                    reflexive=_detect_reflexive(doc, all_idxs),
                ),
                all_idxs,
            )
        )
    return out


def passive_aux_participle(doc: spacy.tokens.Doc) -> list[tuple[Group, list[int]]]:
    """Detect French passive voice: subject (nsubj:pass) + être + participle."""
    counter = count(1)
    out: list[tuple[Group, list[int]]] = []
    for tok in doc:
        if tok.dep_ != "aux:pass":
            continue
        if tok.lemma_ not in _ETRE_LEMMAS:
            continue
        head = tok.head
        if head == tok or head.pos_ != "VERB":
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
                    tense=_french_tense_label(head, "passive"),
                    modal=None,
                    reflexive=False,
                ),
                all_idxs,
            )
        )
    return out


def future_ir_a_infinitive(doc: spacy.tokens.Doc) -> list[tuple[Group, list[int]]]:
    """Detect French periphrastic future: aller + infinitive."""
    counter = count(1)
    out: list[tuple[Group, list[int]]] = []
    for tok in doc:
        if tok.pos_ != "VERB":
            continue
        if tok.morph.get("VerbForm") != ["Fin"]:
            continue
        if tok.lemma_ != "aller":
            continue
        for child in tok.children:
            if child.dep_ == "xcomp" and child.pos_ == "VERB" and child.morph.get("VerbForm") == ["Inf"]:
                all_tokens = [tok, child]
                all_idxs = sorted([t.i for t in all_tokens])
                surface = f"{tok.text} {child.text}"
                out.append(
                    (
                        Group(
                            id=_make_id(counter),
                            type="future",
                            head=child.text,
                            lemma=_verb_lemma(child),
                            surface=surface,
                            tense=_french_tense_label(child, "future"),
                            modal=None,
                            reflexive=False,
                        ),
                        all_idxs,
                    )
                )
    return out


def modal_infinitive(doc: spacy.tokens.Doc) -> list[tuple[Group, list[int]]]:
    """Detect French modal verbs: pouvoir/devoir + infinitive."""
    counter = count(1)
    out: list[tuple[Group, list[int]]] = []
    for tok in doc:
        if tok.pos_ != "VERB":
            continue
        if tok.morph.get("VerbForm") != ["Fin"]:
            continue
        if tok.lemma_ not in _MODAL_LEMMAS:
            continue
        for child in tok.children:
            if child.dep_ == "xcomp" and child.pos_ == "VERB" and child.morph.get("VerbForm") == ["Inf"]:
                all_tokens = [tok, child]
                all_idxs = sorted([t.i for t in all_tokens])
                surface = f"{tok.text} {child.text}"
                out.append(
                    (
                        Group(
                            id=_make_id(counter),
                            type="modal",
                            head=child.text,
                            lemma=_verb_lemma(child),
                            surface=surface,
                            tense=_french_tense_label(tok, "modal"),
                            modal=tok.lemma_,
                            reflexive=False,
                        ),
                        all_idxs,
                    )
                )
    return out


def reflexive_verb(doc: spacy.tokens.Doc) -> list[tuple[Group, list[int]]]:
    """Detect French reflexive verbs: reflexive pronoun + verb with être.

    e.g. 'Je me suis levé', 'Je me suis couché'.
    """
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
            if child.pos_ == "AUX" and child.dep_ in {"aux:tense", "aux:pass"}:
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
                    tense=_french_tense_label(tok, "reflexive"),
                    modal=None,
                    reflexive=True,
                ),
                all_idxs,
            )
        )
    return out


RULES_FR = [
    passive_aux_participle,
    perfect_aux_participle,
    future_ir_a_infinitive,
    modal_infinitive,
    reflexive_verb,
]
