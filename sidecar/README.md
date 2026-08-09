# Linea Sidecar

Local Python service that runs spaCy and returns multi-token group annotations for paragraphs in five languages (Dutch, German, Spanish, French, Italian). It backs the webapp's `/api/group` route, which feeds the reader's chain card. Ships in `docker compose` alongside the webapp.

## Setup

```bash
cd sidecar
uv venv
source .venv/bin/activate
uv pip install -e .
python -m spacy download nl_core_news_lg
python -m spacy download de_core_news_sm
python -m spacy download es_core_news_lg
python -m spacy download fr_core_news_lg
python -m spacy download it_core_news_lg
```

## Run

```bash
uvicorn group:app --port 8001 --reload
```

The webapp's `/api/group` route proxies here. Override the URL with `GROUP_SIDECAR_URL` if needed. Press `Ctrl+C` to stop it.

## Test

```bash
pytest tests/
```
