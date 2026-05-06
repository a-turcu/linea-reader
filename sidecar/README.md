# Linea Sidecar

Local Python service that runs spaCy and returns multi-token group annotations for Dutch paragraphs. Used only by `/mockup` during prototyping. Not deployed.

## Setup

```bash
cd sidecar
uv venv
source .venv/bin/activate
uv pip install -e .
python -m spacy download nl_core_news_lg
```

## Run

```bash
uvicorn group:app --port 8001 --reload
```

The webapp's `/api/group` route proxies here. Override the URL with `GROUP_SIDECAR_URL` if needed.

## Test

```bash
pytest tests/
```
