# One image for both processes:
#   agent: docker run --env-file .env pal
#   API:   docker run --env-file .env -p 8000:8000 pal uv run --no-sync uvicorn api:app --app-dir src --host 0.0.0.0 --port 8000
# Both need the same PAL_DATA volume, because they share one SQLite file.
FROM ghcr.io/astral-sh/uv:python3.12-bookworm-slim

ENV PYTHONUNBUFFERED=1 UV_COMPILE_BYTECODE=1 PAL_DATA=/data
RUN adduser --disabled-password --gecos "" --home /app --shell /sbin/nologin --uid 10001 pal && mkdir /data && chown pal /data
WORKDIR /app

COPY pyproject.toml uv.lock ./
RUN uv sync --locked --no-dev --no-install-project
COPY src ./src
RUN uv sync --locked --no-dev

USER pal
VOLUME /data
CMD ["uv", "run", "--no-sync", "src/agent.py", "start"]
