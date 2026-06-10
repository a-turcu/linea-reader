from itertools import count

import simplemma
import spacy

from schemas import Group

_PERFECT_AUX_LEMMAS = {"haben", "sein"}
_MODAL_LEMMAS = {
    "können", "müssen", "wollen", "sollen", "dürfen", "mögen",
    "kann", "muss", "will", "soll", "darf", "mag",
    "konnte", "musste", "wollte", "sollte", "durfte", "mochte",
    "gewollt", "gemusst", "gekonnt", "gesollt", "gedurft", "gemocht",
}
_REFLEXIVE_PRONOUNS = {"sich", "mir", "dir", "uns", "euch", "mich", "dich"}


def _german_tense_label(token: spacy.tokens.Token, group_type: str) -> str:
    """Map German verb morphology to tense label."""
    verb_form = token.morph.get("VerbForm", [])
    tense = token.morph.get("Tense", [])
    mood = token.morph.get("Mood", [])

    if group_type == "perfect":
        return "vollendet"
    elif group_type == "future":
        return "zukünftig"
    elif group_type == "passive":
        return "passiv"
    elif group_type == "separable":
        if "Part" in verb_form:
            return "vollendet"
        return "gegenwärtig"
    elif "Part" in verb_form:
        return "vollendet"
    elif "Pres" in tense:
        return "gegenwärtig"
    elif "Past" in tense:
        return "vergangen"
    return "gegenwärtig"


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
        if tok.text.lower() in _REFLEXIVE_PRONOUNS or tok.lemma_ in _REFLEXIVE_PRONOUNS:
            return True
        for child in tok.children:
            if child.lemma_ in _REFLEXIVE_PRONOUNS:
                return True
    return False

_ZIJN_PERFECT_VERBS: frozenset[str] = frozenset({
    "gehen", "kommen", "ankommen", "abreisen", "abreisen",
    "eintreten", "austreten", "zurückkommen", "zurückkehren",
    "umziehen", "auswandern", "einwandern",
    "laufen", "rennen", "fahren", "fliegen", "schwimmen", "klettern",
    "fallen", "springen", "steigen", "sinken", "gleiten",
    "reisen", "wandern", "vergehen",
    "werden", "sterben", "versterben", "umkommen", "verunglücken",
    "entstehen", "verschwinden", "geschehen", "gelingen", "misslingen",
    "bleiben", "aufstehen",
    "beginnen", "aufhören", "enden",
})


def _make_id(counter: count) -> str:
    return f"g{next(counter)}"


def _verb_lemma(token: spacy.tokens.Token) -> str:
    """Return a German verb infinitive, falling back to simplemma when spaCy's
    lemmatizer leaves a finite/participle form unchanged.

    spaCy de_core_news_sm's lemmatizer occasionally fails on common forms
    (e.g. 'hat gelesen' → 'lesen', but 'schrieb' → 'schrieb'). German infinitives
    end in '-en' or '-n', so we trust spaCy when its output already matches that
    shape and otherwise consult simplemma.
    """
    sp = token.lemma_
    if sp.endswith(("en", "n")):
        return sp
    return simplemma.lemmatize(token.text, lang="de")


def perfect_aux_participle(doc: spacy.tokens.Doc) -> list[tuple[Group, list[int]]]:
    """Detect German perfect tense: AUX (haben/sein) + past participle VERB.

    spaCy de_core_news_sm uses dep_='oc' for the participle (object clause).
    The AUX is the ROOT; the participle is its child with dep_='oc' and head=AUX.
    """
    counter = count(1)
    out: list[tuple[Group, list[int]]] = []
    for tok in doc:
        if tok.pos_ != "VERB":
            continue
        if tok.morph.get("VerbForm") != ["Part"]:
            continue
        head = tok.head
        if head is tok:
            continue
        if head.pos_ != "AUX":
            continue
        if head.lemma_ not in _PERFECT_AUX_LEMMAS:
            continue
        if tok.sent.start != head.sent.start:
            continue
        if head.lemma_ == "sein" and _verb_lemma(tok) not in _ZIJN_PERFECT_VERBS:
            continue
        a, b = sorted((tok.i, head.i))
        idxs = [a, b]
        surface = f"{doc[a].text} {doc[b].text}"
        group = Group(
            id=_make_id(counter),
            type="perfect",
            head=tok.text,
            lemma=_verb_lemma(tok),
            surface=surface,
            tense=_german_tense_label(tok, "perfect"),
            modal=_detect_modal(doc, idxs),
            reflexive=_detect_reflexive(doc, idxs),
        )
        out.append((group, idxs))
    return out


def passive_aux_participle(doc: spacy.tokens.Doc) -> list[tuple[Group, list[int]]]:
    """Detect German passive voice: werden + past participle.

    spaCy de_core_news_sm: werden is the child of the ROOT AUX, and the
    participle is a child of werden. For Zustandspassiv (ist/war + Part + werden),
    werden itself is a past participle with head = sein/haben.
    """
    counter = count(1)
    out: list[tuple[Group, list[int]]] = []
    for tok in doc:
        if tok.pos_ != "VERB":
            continue
        if tok.morph.get("VerbForm") != ["Part"]:
            continue
        head = tok.head
        if head is tok or head.pos_ != "AUX":
            continue
        if head.lemma_ not in {"werden", "sein", "haben"}:
            continue
        root_aux = head
        if head.lemma_ in {"sein", "haben"}:
            pass
        else:
            root_aux = head
        a, b = sorted((tok.i, head.i))
        surface_tokens = [t.text for t in doc[a : b + 1]]
        surface = " ".join(surface_tokens)
        idxs = [a, b]
        out.append(
            (
                Group(
                    id=_make_id(counter),
                    type="passive",
                    head=tok.text,
                    lemma=_verb_lemma(tok),
                    surface=surface,
                    tense=_german_tense_label(tok, "passive"),
                    modal=_detect_modal(doc, idxs),
                    reflexive=_detect_reflexive(doc, idxs),
                ),
                idxs,
            )
        )
    return out


def future_aux_infinitive(doc: spacy.tokens.Doc) -> list[tuple[Group, list[int]]]:
    """Detect German periphrastic future: 'werden' + infinitive VERB.

    e.g. 'wird kommen', 'würde bestimmen', etc.

    spaCy de_core_news_sm: ROOT = werden, infinitive has dep_='oc' and head=werden.
    """
    counter = count(1)
    out: list[tuple[Group, list[int]]] = []
    for tok in doc:
        if tok.pos_ != "VERB":
            continue
        if tok.morph.get("VerbForm") != ["Inf"]:
            continue
        head = tok.head
        if head is tok or head.pos_ != "AUX":
            continue
        if head.lemma_ != "werden":
            continue
        if tok.sent.start != head.sent.start:
            continue

        auxiliaries = [tok]
        for sibling in head.children:
            if sibling.pos_ == "VERB" and sibling != tok and sibling.morph.get("VerbForm") == ["Inf"]:
                auxiliaries.append(sibling)

        xcomp_children = [c for c in tok.children if c.dep_ == "xcomp" and c.pos_ == "VERB"]
        if xcomp_children:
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
                            tense=_german_tense_label(head, "future"),
                            modal=_detect_modal(doc, idxs),
                            reflexive=_detect_reflexive(doc, idxs),
                        ),
                        idxs,
                    )
                )
        else:
            all_tokens = [tok, head] + [a for a in auxiliaries if a != tok]
            all_idxs = sorted([t.i for t in all_tokens])
            surface = " ".join(doc[i].text for i in all_idxs)
            idxs = all_idxs
            out.append(
                (
                    Group(
                        id=_make_id(counter),
                        type="future",
                        head=tok.text,
                        lemma=_verb_lemma(tok),
                        surface=surface,
                        tense=_german_tense_label(head, "future"),
                        modal=_detect_modal(doc, idxs),
                        reflexive=_detect_reflexive(doc, idxs),
                    ),
                    idxs,
                )
            )
    return out


_PRT_DEPS = {"compound:prt", "svp"}


def separable_verb_contiguous(doc: spacy.tokens.Doc) -> list[tuple[Group, list[int]]]:
    """Detect German separable verbs via compound:prt or svp dependency relation.

    e.g. 'Er setzt an.' (contiguous with svp) or 'rief ... auf' (discontinuous).
    """
    counter = count(1)
    out: list[tuple[Group, list[int]]] = []
    for tok in doc:
        if tok.dep_ not in _PRT_DEPS:
            continue
        head = tok.head
        if head.pos_ not in {"VERB", "AUX"}:
            continue
        a, b = sorted((head.i, tok.i))
        surface_tokens = [t.text for t in doc[a : b + 1]]
        surface = " ".join(surface_tokens)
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
                    tense=_german_tense_label(head, "separable"),
                    modal=_detect_modal(doc, idxs),
                    reflexive=_detect_reflexive(doc, idxs),
                ),
                idxs,
            )
        )
    return out


def future_passive_aux_infinitive(doc: spacy.tokens.Doc) -> list[tuple[Group, list[int]]]:
    """Detect German periphrastic future passive: 'werden' + 'werden' + past participle.

    e.g. 'wird angerufen werden' — future aux + passive aux + participle.

    spaCy parse chain: wird (ROOT) → werden (Inf, passive aux) → angerufen (Part).
    We detect via the infinitive werden whose child is a past participle.
    """
    counter = count(1)
    out: list[tuple[Group, list[int]]] = []
    for tok in doc:
        if tok.morph.get("VerbForm") != ["Inf"]:
            continue
        if tok.pos_ not in {"VERB", "AUX"}:
            continue
        head = tok.head
        if head is tok or head.pos_ != "AUX":
            continue
        if head.lemma_ != "werden":
            continue
        if tok.sent.start != head.sent.start:
            continue
        participle = None
        for child in tok.children:
            if child.pos_ == "VERB" and child.morph.get("VerbForm") == ["Part"]:
                participle = child
                break
        if not participle:
            continue
        root_werden = head
        a, b, c = sorted((tok.i, root_werden.i, participle.i))
        surface = " ".join(t.text for t in doc[a : c + 1])
        idxs = [a, b, c]
        out.append(
            (
                Group(
                    id=_make_id(counter),
                    type="future",
                    head=participle.text,
                    lemma=_verb_lemma(participle),
                    surface=surface,
                    tense="passiv_zukunft",
                    modal=_detect_modal(doc, idxs),
                    reflexive=_detect_reflexive(doc, idxs),
                ),
                idxs,
            )
        )
    return out


def reflexive_verb(doc: spacy.tokens.Doc) -> list[tuple[Group, list[int]]]:
    """Detect German reflexive verbs: verb + reflexive pronoun (sich, mich, etc.).

    e.g., 'erinnert sich', 'meldet sich an', 'fühlt sich krank'.

    spaCy de_core_news_sm parses reflexive pronoun as dep_='oa' (object) with
    pos_='PRON' and lemma_='sich'/'mich'/'dich'/'uns'/'euch'.
    """
    counter = count(1)
    out: list[tuple[Group, list[int]]] = []
    for tok in doc:
        if tok.pos_ != "VERB":
            continue
        for child in tok.children:
            if child.pos_ == "PRON" and child.lemma_ in _REFLEXIVE_PRONOUNS:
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
                            tense=_german_tense_label(tok, "reflexive"),
                            modal=None,
                            reflexive=True,
                        ),
                        idxs,
                    )
                )
                break
    return out


RULES_DE = [
    perfect_aux_participle,
    future_passive_aux_infinitive,
    passive_aux_participle,
    future_aux_infinitive,
    separable_verb_contiguous,
    reflexive_verb,
]