from functools import lru_cache
from itertools import count

import spacy
from fastapi import FastAPI

from rules import RULES
from schemas import Group, GroupRequest, GroupResponse, Token

app = FastAPI(title="Linea Sidecar", version="0.1.0")


@lru_cache(maxsize=4)
def _load_model(lang: str) -> spacy.language.Language:
    if lang == "nl":
        return spacy.load("nl_core_news_lg")
    if lang == "de":
        return spacy.load("de_core_news_lg")
    if lang == "es":
        return spacy.load("es_core_news_lg")
    if lang == "fr":
        return spacy.load("fr_core_news_lg")
    if lang == "it":
        return spacy.load("it_core_news_lg")
    raise ValueError(f"Unsupported lang: {lang}")


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/group", response_model=GroupResponse)
def group(req: GroupRequest) -> GroupResponse:
    nlp = _load_model(req.lang)
    doc = nlp(req.text)

    rules = RULES.get(req.lang, [])
    raw: list[tuple[Group, list[int]]] = []
    for rule in rules:
        raw.extend(rule(doc))

    # Re-id with a single monotonic counter so ids are unique across rules.
    # Sort by length (descending) - longest match wins when tokens overlap.
    raw.sort(key=lambda g: -len(g[1]))
    id_counter = count(1)
    token_to_group: dict[int, str] = {}
    groups_out: list[Group] = []
    for g, idxs in raw:
        # Skip if any token already claimed
        if any(i in token_to_group for i in idxs):
            continue
        gid = f"g{next(id_counter)}"
        for i in idxs:
            token_to_group[i] = gid
        groups_out.append(g.model_copy(update={"id": gid}))

    tokens = [
        Token(
            text=t.text,
            start=t.idx,
            end=t.idx + len(t.text),
            groupId=token_to_group.get(t.i),
            pos=t.pos_,
            lemma=t.lemma_,
            verb_form=t.morph.get("VerbForm", [None])[0] if t.morph.get("VerbForm") else None,
            tense=t.morph.get("Tense", [None])[0] if t.morph.get("Tense") else None,
        )
        for t in doc
    ]
    return GroupResponse(tokens=tokens, groups=groups_out)
