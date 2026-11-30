FROM python:3.12-slim

COPY --from=ghcr.io/astral-sh/uv:0.13.10 /uv /uvx /bin/

WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy

COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-install-project --no-dev

RUN adduser --disabled-password --gecos "" --uid 10001 app
COPY --chown=app:app . .
RUN uv sync --frozen --no-dev
RUN chown -R app:app /app

USER app

EXPOSE 8000

# Apply migrations + load demo seed (only when empty), then serve.
# Cloud Run injects PORT; local docker compose uses the default 8000.
# Migrations and demo seed are opt-in for local development only. Production runs
# the forward Alembic migration in a one-off Cloud Run Job before traffic moves.
ENV RUN_MIGRATIONS_ON_START=false
CMD ["sh", "-c", "if [ \"$RUN_MIGRATIONS_ON_START\" = true ]; then uv run --no-dev alembic upgrade head && uv run --no-dev python -m app.seed; fi && exec uv run --no-dev uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
