#!/bin/bash
PORT=${PORT:-8000}
WORKERS=${WORKERS:-1}
exec uvicorn server:app --host 0.0.0.0 --port "$PORT" --workers "$WORKERS" --timeout-keep-alive 65
