---
name: phase-check
description: End-of-phase gate for Organizy. Use when the user types /phase-check or asks "does the whole stack work?" / "is Docker green?". Runs backend and frontend lint + tests, then builds a THROWAWAY Docker stack, polls /health, smoke-tests it and removes it. Read-only for code: never fixes, commits or pushes. Never touches the real volumes.
---

# /phase-check: lint, tests, then the whole stack in Docker

`/check` answers "is the code green?". `/phase-check` also answers "does it run as
containers?". Run every step even if one fails, so the table is complete.

## Before you start
- Docker Desktop must be running (`docker info`). If not, start it or say so.
- The dev DB must be up for pytest: `docker compose -f docker-compose.dev.yml up -d`.
- Never read `.env`. Never run `docker compose down -v` on the projects `organizy`
  or `organizy-dev`: those volumes hold real data. The script below only uses
  the throwaway project `organizy-check`.

## Steps (from the repo root)
1. Backend lint: `cd backend; uv run ruff check .; uv run black --check .`
2. Backend tests: `cd backend; uv run pytest -q` (note "N passed")
3. Frontend: from `frontend/`: `npm run lint`, `npm run typecheck`, `npm test`
   (note "Tests N passed"), `npm run format:check`
4. Stack: `uv run --project backend python .claude/skills/phase-check/scripts/stack_check.py`
   - builds both images, starts `organizy-check` on http://localhost:3300 with a
     random login password, waits for health checks, checks non-root users,
     polls `/health`, then smoke-tests login, CSRF, seeded data, photo upload
     and the login rate limit, and finally removes the stack (`down -v`).
   - add `--keep` to leave it running for a manual look in the browser.
   - takes ~1–3 min (longer on the first build).

## Report
One table, then details only for failures:

| Check | Result |
|---|---|
| Backend lint (ruff, black) | ✅ / ❌ |
| Backend tests | ✅ N passed / ❌ N failed |
| Frontend lint / typecheck / format | ✅ / ❌ which one |
| Frontend tests | ✅ N passed / ❌ |
| Docker build + health | ✅ / ❌ which service |
| Non-root containers | ✅ / ❌ |
| Smoke tests (via the frontend proxy) | ✅ N/N / ❌ which ones |
| Image sizes | backend X MB, frontend Y MB (CONTENT SIZE from `docker image ls`) |

For each ❌: the first 10–20 relevant lines and a one-line guess at the cause
(for a failed build, also `docker compose -p organizy-check logs --tail 50 <service>`).
End with "Phase check passed." or "Not ready: fix the ❌ rows first."
