FROM python:3.11-slim AS builder

WORKDIR /app

RUN pip install --no-cache-dir uv

COPY pyproject.toml uv.lock ./
RUN uv sync --frozen

COPY . .

RUN uv run python -m spacy download nl_core_news_lg && \
    uv run python -m spacy download de_core_news_sm && \
    uv run python -m spacy download es_core_news_lg && \
    uv run python -m spacy download fr_core_news_lg && \
    uv run python -m spacy download it_core_news_lg

FROM python:3.11-slim

WORKDIR /app

COPY --from=builder /app/.venv /app/.venv
COPY --from=builder /app /app

ENV PATH="/app/.venv/bin:$PATH"

EXPOSE 8001

CMD ["uvicorn", "group:app", "--host", "0.0.0.0", "--port", "8001"]
