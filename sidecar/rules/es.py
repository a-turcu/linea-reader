from itertools import count

import simplemma
import spacy

from schemas import Group

_PERFECT_AUX_LEMMAS = {"haber"}
_MODAL_LEMMAS = {
    "poder", "deber", "querer", "saber", "tener", "haber",
    "puede", "debe", "quiere", "sabe", "tiene", "hay",
    "podría", "debería", "querría", "sabría", "tendría",
    "podría", "debería", "querría", "sabría", "habría",
    "podido", "debido", "querido", "sabido", "tenido", "habido",
}
_REFLEXIVE_PRONOUNS = {"se", "me", "te", "nos", "os"}
_REFLEXIVE_DEPS = {"expl:pv", "expl:pass"}


def _spanish_tense_label(token: spacy.tokens.Token, group_type: str) -> str:
    """Map Spanish verb morphology to tense label."""
    verb_form = token.morph.get("VerbForm", [])
    tense = token.morph.get("Tense", [])
    mood = token.morph.get("Mood", [])

    if group_type == "perfect":
        return "pretérito perfecto"
    elif group_type == "progressive":
        return "presente continuo"
    elif group_type == "passive":
        return "voz pasiva"
    elif group_type == "future":
        return "futuro"
    elif group_type == "modal":
        return "potencial"
    elif group_type == "reflexive":
        if "Past" in tense:
            return "pasado"
        elif "Pres" in tense:
            return "presente"
        return "presente"
    return "presente"


def _detect_modal(doc: spacy.tokens.Doc, indices: list[int]) -> str | None:
    """Detect if group involves modal verb."""
    for i in indices:
        if doc[i].lemma_ in _MODAL_LEMMAS:
            return doc[i].lemma_
    return None


def _detect_reflexive(doc: spacy.tokens.Doc, indices: list[int]) -> bool:
    """Detect if group involves reflexive pronoun."""
    for i in indices:
        tok = doc[i]
        if tok.text.lower() in _REFLEXIVE_PRONOUNS:
            return True
        if tok.dep_ in _REFLEXIVE_DEPS:
            return True
    return False


def _make_id(counter: count) -> str:
    return f"g{next(counter)}"


def _verb_lemma(token: spacy.tokens.Token) -> str:
    """Return a Spanish verb infinitive, falling back to simplemma when spaCy's
    lemmatizer leaves a finite/participle form unchanged.

    spaCy es_core_news_lg's lemmatizer occasionally fails on common forms
    (e.g. imperative 'siéntate' → 'siéntatir'). Spanish infinitives end
    in '-ar', '-er', or '-ir', so we trust spaCy when its output already matches
    that shape and otherwise consult simplemma.
    """
    sp = token.lemma_
    if sp.endswith(("ar", "er", "ir")):
        return sp
    return simplemma.lemmatize(token.text, lang="es")


def _follow_chain(token: spacy.tokens.Token) -> spacy.tokens.Token:
    """Follow the auxiliary chain to get the main verb."""
    current = token
    while current.head != current and current.head.pos_ in {"VERB", "AUX"}:
        if current.dep_ in {"aux", "aux:pass", "xcomp"}:
            current = current.head
        else:
            break
    return current


def perfect_aux_participle(doc: spacy.tokens.Doc) -> list[tuple[Group, list[int]]]:
    """Detect Spanish perfect tense: AUX (haber) + past participle VERB.

    spaCy es_core_news_lg: haber (AUX, dep=aux) → head → participle (VERB, VerbForm=Part).
    """
    counter = count(1)
    out: list[tuple[Group, list[int]]] = []
    for tok in doc:
        if tok.dep_ != "aux":
            continue
        if tok.lemma_ not in _PERFECT_AUX_LEMMAS:
            continue
        head = tok.head
        if head == tok:
            continue
        if head.pos_ != "VERB":
            continue
        if head.morph.get("VerbForm") != ["Part"]:
            continue
        if tok.sent.start != head.sent.start:
            continue
        participle = _follow_chain(head)
        a, b = sorted((tok.i, head.i))
        idxs = [a, b]
        surface = f"{doc[a].text} {doc[b].text}"
        group = Group(
            id=_make_id(counter),
            type="perfect",
            head=head.text,
            lemma=_verb_lemma(head),
            surface=surface,
            tense=_spanish_tense_label(head, "perfect"),
            modal=_detect_modal(doc, idxs),
            reflexive=_detect_reflexive(doc, idxs),
        )
        out.append((group, idxs))
    return out


def progressive_aux_gerund(doc: spacy.tokens.Doc) -> list[tuple[Group, list[int]]]:
    """Detect Spanish progressive tense: AUX (estar) + gerund VERB.

    spaCy es_core_news_lg: estar (AUX, dep=aux) → head → gerund (VERB, VerbForm=Ger).
    """
    counter = count(1)
    out: list[tuple[Group, list[int]]] = []
    for tok in doc:
        if tok.dep_ != "aux":
            continue
        if tok.lemma_ != "estar":
            continue
        head = tok.head
        if head == tok:
            continue
        if head.pos_ != "VERB":
            continue
        if head.morph.get("VerbForm") != ["Ger"]:
            continue
        if tok.sent.start != head.sent.start:
            continue
        a, b = sorted((tok.i, head.i))
        idxs = [a, b]
        surface = f"{doc[a].text} {doc[b].text}"
        group = Group(
            id=_make_id(counter),
            type="progressive",
            head=head.text,
            lemma=_verb_lemma(head),
            surface=surface,
            tense=_spanish_tense_label(head, "progressive"),
            modal=_detect_modal(doc, idxs),
            reflexive=_detect_reflexive(doc, idxs),
        )
        out.append((group, idxs))
    return out


def passive_aux_participle(doc: spacy.tokens.Doc) -> list[tuple[Group, list[int]]]:
    """Detect Spanish passive voice: ser + past participle.

    spaCy es_core_news_lg: ser (AUX, dep=aux) → head → participle (VERB, VerbForm=Part).
    """
    counter = count(1)
    out: list[tuple[Group, list[int]]] = []
    for tok in doc:
        if tok.dep_ != "aux":
            continue
        if tok.lemma_ != "ser":
            continue
        head = tok.head
        if head == tok or head.pos_ != "VERB":
            continue
        if head.morph.get("VerbForm") != ["Part"]:
            continue
        if tok.sent.start != head.sent.start:
            continue
        a, b = sorted((tok.i, head.i))
        surface_tokens = [t.text for t in doc[a : b + 1]]
        surface = " ".join(surface_tokens)
        idxs = [a, b]
        out.append(
            (
                Group(
                    id=_make_id(counter),
                    type="passive",
                    head=head.text,
                    lemma=_verb_lemma(head),
                    surface=surface,
                    tense=_spanish_tense_label(head, "passive"),
                    modal=_detect_modal(doc, idxs),
                    reflexive=_detect_reflexive(doc, idxs),
                ),
                idxs,
            )
        )
    return out


def future_ir_a_infinitive(doc: spacy.tokens.Doc) -> list[tuple[Group, list[int]]]:
    """Detect Spanish periphrastic future: ir + a + infinitive VERB.

    e.g. 'Voy a salir', 'Iba a salir'.

    spaCy es_core_news_lg: ir (AUX, dep=aux) with child 'a' (ADP, dep=mark) → head = infinitive.
    """
    counter = count(1)
    out: list[tuple[Group, list[int]]] = []
    for tok in doc:
        if tok.dep_ != "aux":
            continue
        if tok.lemma_ != "ir":
            continue
        head = tok.head
        if head == tok or head.pos_ != "VERB":
            continue
        if head.morph.get("VerbForm") != ["Inf"]:
            continue
        if tok.sent.start != head.sent.start:
            continue
        has_a = False
        for child in head.children:
            if child.dep_ == "mark" and child.text.lower() == "a":
                has_a = True
                break
        if not has_a:
            continue
        a, b = sorted((tok.i, head.i))
        all_tokens = [tok, head]
        for child in head.children:
            if child.dep_ == "mark" and child.text.lower() == "a":
                all_tokens.append(child)
        all_idxs = sorted([t.i for t in all_tokens])
        surface_tokens = [doc[i].text for i in all_idxs]
        surface = " ".join(surface_tokens)
        idxs = all_idxs
        out.append(
            (
                Group(
                    id=_make_id(counter),
                    type="future",
                    head=head.text,
                    lemma=_verb_lemma(head),
                    surface=surface,
                    tense=_spanish_tense_label(head, "future"),
                    modal=_detect_modal(doc, idxs),
                    reflexive=_detect_reflexive(doc, idxs),
                ),
                idxs,
            )
        )
    return out


def modal_infinitive(doc: spacy.tokens.Doc) -> list[tuple[Group, list[int]]]:
    """Detect Spanish modal verbs: poder/deber + infinitive or modal + haber + participle.

    e.g. 'Puedo hacerlo', 'Debes haberlo visto', 'Podría haber terminado'.
    """
    counter = count(1)
    out: list[tuple[Group, list[int]]] = []
    for tok in doc:
        if tok.dep_ != "aux":
            continue
        if tok.lemma_ not in _MODAL_LEMMAS:
            continue
        head = tok.head
        if head == tok:
            continue
        if head.pos_ not in {"VERB", "AUX"}:
            continue
        if tok.sent.start != head.sent.start:
            continue
        if head.pos_ == "VERB" and head.morph.get("VerbForm") == ["Inf"]:
            all_tokens = [tok, head]
            all_idxs = sorted([t.i for t in all_tokens])
            surface = f"{tok.text} {head.text}"
            out.append(
                (
                    Group(
                        id=_make_id(counter),
                        type="modal",
                        head=head.text,
                        lemma=_verb_lemma(head),
                        surface=surface,
                        tense=_spanish_tense_label(head, "modal"),
                        modal=tok.lemma_,
                        reflexive=_detect_reflexive(doc, all_idxs),
                    ),
                    all_idxs,
                )
            )
        elif head.pos_ == "AUX" and head.lemma_ in _PERFECT_AUX_LEMMAS:
            for child in head.children:
                if child.pos_ == "VERB" and child.morph.get("VerbForm") == ["Part"]:
                    all_tokens = [tok, head, child]
                    all_idxs = sorted([t.i for t in all_tokens])
                    surface = f"{tok.text} {head.text} {child.text}"
                    out.append(
                        (
                            Group(
                                id=_make_id(counter),
                                type="modal",
                                head=child.text,
                                lemma=_verb_lemma(child),
                                surface=surface,
                                tense=_spanish_tense_label(child, "modal"),
                                modal=tok.lemma_,
                                reflexive=_detect_reflexive(doc, all_idxs),
                            ),
                            all_idxs,
                        )
                    )
        elif head.pos_ == "VERB" and head.morph.get("VerbForm") == ["Part"]:
            if tok.pos_ == "VERB":
                continue
            if tok.lemma_ == "haber":
                continue
            all_tokens = [tok]
            for sibling in doc:
                if sibling != tok and sibling.head == head and sibling.dep_ == "aux":
                    all_tokens.append(sibling)
            all_tokens.append(head)
            all_idxs = sorted([t.i for t in all_tokens])
            surface = " ".join(doc[i].text for i in all_idxs)
            out.append(
                (
                    Group(
                        id=_make_id(counter),
                        type="modal",
                        head=head.text,
                        lemma=_verb_lemma(head),
                        surface=surface,
                        tense=_spanish_tense_label(head, "modal"),
                        modal=tok.lemma_,
                        reflexive=_detect_reflexive(doc, all_idxs),
                    ),
                    all_idxs,
                )
            )
    return out


def reflexive_verb(doc: spacy.tokens.Doc) -> list[tuple[Group, list[int]]]:
    """Detect Spanish reflexive verbs: verb + reflexive pronoun (se, me, te, nos).

    e.g., 'Me levanto', 'Se ha arrepentido', 'Se está divirtiendo', 'Se cortó el pelo'.
    """
    counter = count(1)
    out: list[tuple[Group, list[int]]] = []
    for tok in doc:
        if tok.pos_ != "VERB":
            continue
        for child in tok.children:
            if child.pos_ == "PRON" and child.text.lower() in _REFLEXIVE_PRONOUNS:
                if child.dep_ not in _REFLEXIVE_DEPS:
                    continue
                all_tokens = [tok, child]
                for sibling in tok.children:
                    if sibling.dep_ == "aux" and sibling != child:
                        all_tokens.append(sibling)
                all_idxs = sorted([t.i for t in all_tokens])
                surface = " ".join(doc[i].text for i in all_idxs)
                idxs = all_idxs
                out.append(
                    (
                        Group(
                            id=_make_id(counter),
                            type="reflexive",
                            head=tok.text,
                            lemma=_verb_lemma(tok),
                            surface=surface,
                            tense=_spanish_tense_label(tok, "reflexive"),
                            modal=None,
                            reflexive=True,
                        ),
                        idxs,
                    )
                )
                break
    return out


RULES_ES = [
    perfect_aux_participle,
    progressive_aux_gerund,
    passive_aux_participle,
    future_ir_a_infinitive,
    modal_infinitive,
    reflexive_verb,
]
