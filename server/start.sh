#!/bin/bash
PORT=${PORT:-8001}
WORKERS=${WORKERS:-1}
RELOAD=${RELOAD:-""}
if [ -n "$RELOAD" ]; then
  exec uvicorn group:app --host 0.0.0.0 --port "$PORT" --reload
else
  exec uvicorn group:app --host 0.0.0.0 --port "$PORT" --workers "$WORKERS"
fi
