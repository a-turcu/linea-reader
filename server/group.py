import os
import tempfile
from contextlib import asynccontextmanager
from itertools import count
from threading import Lock

import spacy
from fastapi import FastAPI, UploadFile, File

from rules import RULES
from schemas import Group, GroupRequest, GroupBatchRequest, GroupBatchResponse, GroupResponse, Token

from parse_pdf import extract_book_content

BATCH_SIZE = 16

_MODELS: dict[str, spacy.language.Language] = {}
_MODEL_LOCKS: dict[str, Lock] = {}
_LOAD_LOCK = Lock()

_MAPPING = {
    "nl": "nl_core_news_md",
    "de": "de_core_news_md",
    "es": "es_core_news_md",
    "fr": "fr_core_news_md",
    "it": "it_core_news_md",
}


def _model_for(lang: str) -> spacy.language.Language:
    m = _MODELS.get(lang)
    if m is not None:
        return m
    with _LOAD_LOCK:
        m = _MODELS.get(lang)
        if m is not None:
            return m
        key = _MAPPING.get(lang)
        if key is None:
            raise ValueError(f"Unsupported lang: {lang}")
        m = spacy.load(key)
        _MODELS[lang] = m
        _MODEL_LOCKS[lang] = Lock()
        return m


@asynccontextmanager
async def lifespan(app: FastAPI):
    for lang in _MAPPING:
        _model_for(lang)
    yield
    _MODELS.clear()


app = FastAPI(title="Linea Sidecar", version="0.1.0", lifespan=lifespan)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


def _build_response(doc: spacy.tokens.Doc, rules: list) -> GroupResponse:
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


@app.post("/group", response_model=GroupResponse)
def group(req: GroupRequest) -> GroupResponse:
    nlp = _model_for(req.lang)
    with _MODEL_LOCKS[req.lang]:
        doc = nlp(req.text)
    rules = RULES.get(req.lang, [])
    return _build_response(doc, rules)


@app.post("/parse-pdf")
async def parse_pdf(file: UploadFile = File(...)):
    if not file.filename or not file.filename.lower().endswith(".pdf"):
        from fastapi.responses import JSONResponse
        return JSONResponse({"error": "Only PDF files are supported"}, status_code=400)

    if file.size and file.size > 200 * 1024 * 1024:
        from fastapi.responses import JSONResponse
        return JSONResponse({"error": "File too large (max 200 MB)"}, status_code=413)

    tmp = tempfile.NamedTemporaryFile(delete=False, suffix=".pdf")
    try:
        content = await file.read()
        tmp.write(content)
        tmp.close()
        result = extract_book_content(tmp.name)
        from fastapi.responses import JSONResponse
        return JSONResponse(result.model_dump())
    finally:
        os.unlink(tmp.name)


@app.post("/group/batch", response_model=GroupBatchResponse)
def group_batch(req: GroupBatchRequest) -> GroupBatchResponse:
    nlp = _model_for(req.lang)
    rules = RULES.get(req.lang, [])
    with _MODEL_LOCKS[req.lang]:
        docs = nlp.pipe(req.texts, batch_size=BATCH_SIZE)
        results = [_build_response(doc, rules) for doc in docs]
    return GroupBatchResponse(results=results)
