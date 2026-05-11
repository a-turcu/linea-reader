#!/bin/bash
PORT=${PORT:-80}
WORKERS=${WORKERS:-2}
exec uvicorn group:app --host 0.0.0.0 --port "$PORT" --workers "$WORKERS"
