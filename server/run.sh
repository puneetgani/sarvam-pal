#!/bin/sh
# Start everything Pal needs on this computer. Ctrl+C stops it all.
cd "$(dirname "$0")" || exit 1
trap 'kill 0' INT TERM EXIT

if [ -z "$LIVEKIT_URL" ] && ! grep -q '^LIVEKIT_URL=.' ../.env 2>/dev/null; then
  livekit-server --dev --bind 0.0.0.0 &
fi
# Its own environment, pinned to the commit we reviewed, with no access to our keys.
# The elevated tools only write drafts (RTI letters, a consent form). Nothing is sent.
env -i HOME="$HOME" PATH="$PATH" MCP_INDIA_STACK_ENABLE_ELEVATED_TOOLS=1 MCP_INDIA_STACK_RATE_LIMIT=600/60 uvx --python 3.12 \
  --from "git+https://github.com/rehan1020/MCP-India-Stack@b42e5e580d82e2a6e0732597c28011ddec0cd0de" \
  mcp-india-stack --transport sse --host 127.0.0.1 --port 8101 &
uv run uvicorn api:app --app-dir src --host 0.0.0.0 --port 8000 &
# dev, not start: production mode takes port 8081, which the app's own dev server uses.
uv run src/agent.py dev &
wait
