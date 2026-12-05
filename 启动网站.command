#!/bin/zsh
set -e

PROJECT_DIR=${0:A:h}
PORT=8000

cd "$PROJECT_DIR"
python3 -m http.server "$PORT" &
SERVER_PID=$!
trap 'kill "$SERVER_PID" 2>/dev/null || true' EXIT INT TERM
sleep 1
open "http://127.0.0.1:$PORT/?autostart=1"
wait "$SERVER_PID"
