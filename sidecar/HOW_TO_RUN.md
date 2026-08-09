# How to Run the Sidecar Code

This document explains how to set up and run the Linea Sidecar service.

## Setup

1. Navigate to the sidecar directory:
   ```bash
   cd sidecar
   ```

2. Create a virtual environment using uv:
   ```bash
   uv venv
   ```

3. Activate the virtual environment:
   ```bash
   source .venv/bin/activate
   ```

4. Install the package in development mode:
   ```bash
   uv pip install -e .
   ```

5. Download the required spaCy models (one per supported language):
   ```bash
   python -m spacy download nl_core_news_lg
   python -m spacy download de_core_news_sm
   python -m spacy download es_core_news_lg
   python -m spacy download fr_core_news_lg
   python -m spacy download it_core_news_lg
   ```

## Run

To start the Sidecar service:
```bash
uvicorn group:app --port 8001 --reload
```

The service will be available at http://localhost:8001

The webapp's `/api/group` route proxies to this service. You can override the URL with the `GROUP_SIDECAR_URL` environment variable if needed.

To stop it, press `Ctrl+C` in the terminal running the service.

## Test

To run the tests:
```bash
pytest tests/
```