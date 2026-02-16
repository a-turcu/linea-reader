# Build from project root: docker build -f server/Dockerfile -t reader-api .

# Stage 1: Build — install build tools and compile Python deps
FROM python:3.11-slim AS builder
WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    && rm -rf /var/lib/apt/lists/*

# Install CPU-only PyTorch first (saves ~1.8GB vs full CUDA torch)
RUN pip install --no-cache-dir torch --index-url https://download.pytorch.org/whl/cpu

# Install Python dependencies (excluding simalign and torch)
COPY server/requirements.docker.txt /app/requirements.docker.txt
RUN pip install --no-cache-dir -r requirements.docker.txt

# Install simalign from local copy
COPY simalign/ /app/simalign/
RUN pip install --no-cache-dir /app/simalign/

# Stage 2: Runtime — no build tools, just app + deps
FROM python:3.11-slim
WORKDIR /app

# Copy installed Python packages and binaries from builder
COPY --from=builder /usr/local/lib/python3.11/site-packages /usr/local/lib/python3.11/site-packages
COPY --from=builder /usr/local/bin /usr/local/bin

# Copy server code
COPY server/server.py /app/server.py
COPY server/start.sh /app/start.sh
RUN chmod +x /app/start.sh

# Use consistent model cache path (enables RunPod model caching)
ENV HF_HOME=/app/models

# Pre-download LaBSE model during build (avoids cold-start downloads)
RUN python -c "\
from transformers import AutoModel, AutoTokenizer; \
AutoModel.from_pretrained('sentence-transformers/LaBSE'); \
AutoTokenizer.from_pretrained('sentence-transformers/LaBSE'); \
print('LaBSE model cached successfully')"

# Pre-download spaCy models during build
RUN python -m spacy download nl_core_news_sm && \
    python -m spacy download en_core_web_sm && \
    python -m spacy download it_core_news_sm

# Default environment variables
# RunPod load balancing defaults to port 80
ENV PORT=80
ENV WORKERS=1
ENV CORS_ORIGINS=*

EXPOSE 80

CMD ["/app/start.sh"]
