# Build from project root: docker build -f server/Dockerfile -t reader-api .

# Stage 1: Build — install Python deps
FROM python:3.11-slim AS builder
WORKDIR /app

COPY server/requirements.docker.txt /app/requirements.docker.txt
RUN pip install --no-cache-dir -r requirements.docker.txt

# Stage 2: Runtime — no build tools, just app + deps
FROM python:3.11-slim
WORKDIR /app

# Copy installed Python packages from builder
COPY --from=builder /usr/local/lib/python3.11/site-packages /usr/local/lib/python3.11/site-packages
COPY --from=builder /usr/local/bin /usr/local/bin

# Copy app code
COPY server/group.py /app/group.py
COPY server/schemas.py /app/schemas.py
COPY server/parse_pdf.py /app/parse_pdf.py
COPY server/rules/ /app/rules/
COPY server/start.sh /app/start.sh
RUN chmod +x /app/start.sh

# Pre-download all medium spaCy models during build
RUN python -m spacy download nl_core_news_md \
 && python -m spacy download de_core_news_md \
 && python -m spacy download es_core_news_md \
 && python -m spacy download fr_core_news_md \
 && python -m spacy download it_core_news_md

# Default environment variables
ENV PORT=8001
ENV WORKERS=1
ENV CORS_ORIGINS=*

EXPOSE 80

CMD ["/app/start.sh"]
