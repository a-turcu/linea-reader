# Build from project root: docker build -f server/Dockerfile -t reader-api .
FROM python:3.11-slim

WORKDIR /app

# Install system dependencies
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

# Copy server code
COPY server/server.py /app/server.py
COPY server/start.sh /app/start.sh
RUN chmod +x /app/start.sh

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
