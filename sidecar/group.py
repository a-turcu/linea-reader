from functools import lru_cache

import spacy
from fastapi import FastAPI

from schemas import Group, GroupRequest, GroupResponse, Token

app = FastAPI(title="Linea Sidecar", version="0.1.0")


@lru_cache(maxsize=4)
def _load_model(lang: str) -> spacy.language.Language:
    if lang == "nl":
        return spacy.load("nl_core_news_lg")
    raise ValueError(f"Unsupported lang: {lang}")


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/group", response_model=GroupResponse)
def group(req: GroupRequest) -> GroupResponse:
    nlp = _load_model(req.lang)
    doc = nlp(req.text)
    tokens = [
        Token(text=t.text, start=t.idx, end=t.idx + len(t.text), groupId=None)
        for t in doc
    ]
    return GroupResponse(tokens=tokens, groups=[])
