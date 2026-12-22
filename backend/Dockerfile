# syntax=docker/dockerfile:1
# Organizy API image. Two stages:
#   1. builder: uv installs the locked dependencies into /app/.venv
#   2. runtime: a slim Python with only that venv and the app code, run as a
#      non-root user. No uv, no compiler, no tests in the final image.
# Build: docker build -t organizy-backend ./backend

# Both stages must use the same Python: the venv points at its interpreter.
# The image is written out in each FROM (no ARG) so Dependabot can update it;
# its PR changes both lines together.

# --- 1. builder ---------------------------------------------------------------
FROM python:3.12-slim AS builder
# Pinned to an exact version so builds are repeatable.
COPY --from=ghcr.io/astral-sh/uv:0.12.22 /uv /bin/uv

# Compile .pyc now (faster start), copy instead of hard-linking from the cache
# mount, never download another Python, and install into /app/.venv.
ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=0 \
    UV_PROJECT_ENVIRONMENT=/app/.venv

WORKDIR /app
# Only the lock and pyproject: this layer is cached until dependencies change.
RUN --mount=type=cache,target=/root/.cache/uv \
    --mount=type=bind,source=uv.lock,target=uv.lock \
    --mount=type=bind,source=pyproject.toml,target=pyproject.toml \
    uv sync --locked --no-dev --no-install-project

# --- 2. runtime ---------------------------------------------------------------
FROM python:3.12-slim AS runtime

ENV PATH=/app/.venv/bin:$PATH \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    UPLOADS_DIR=/data/uploads \
    JSON_LOGS=true

# Debian security fixes often land before the next python:slim rebuild (Trivy
# in CI flags them). Only upgrades already-installed packages; nothing new.
# CI passes today's date (YYYY-MM-DD) as SECURITY_REFRESH: a new value reruns
# this step once a day, so the layer cache can't keep packages whose security
# fix is already out. Local builds leave it empty and keep their cache.
ARG SECURITY_REFRESH=
RUN echo "security refresh: ${SECURITY_REFRESH:-local}" \
    && apt-get update \
    && apt-get upgrade -y --no-install-recommends \
    && rm -rf /var/lib/apt/lists/*

# Non-root user. /data/uploads is the only folder it can write to; a named
# volume mounted there starts with this ownership.
RUN groupadd --system --gid 10001 app \
    && useradd --system --uid 10001 --gid app --no-create-home --shell /usr/sbin/nologin app \
    && mkdir -p /data/uploads \
    && chown app:app /data/uploads

WORKDIR /app
COPY --from=builder /app/.venv /app/.venv
# App code stays owned by root: the app user can read it but not change it.
COPY alembic.ini ./
COPY alembic ./alembic
COPY app ./app
# Precompile the app's own .pyc now: at run time the app user can't write them.
RUN python -m compileall -q app alembic

USER app
EXPOSE 8000

# python:slim has no curl, so the probe uses the standard library.
HEALTHCHECK --interval=10s --timeout=5s --start-period=15s --retries=3 \
    CMD ["python", "-c", "import sys, urllib.request; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=4).status == 200 else 1)"]

# One process on purpose: the login rate limiter keeps its counters in memory.
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--no-server-header"]
