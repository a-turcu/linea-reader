#!/bin/bash
PORT=${PORT:-8001}
WORKERS=${WORKERS:-1}
exec uvicorn group:app --host 0.0.0.0 --port "$PORT" --workers "$WORKERS"
