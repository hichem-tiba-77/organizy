---
name: check
description: Run Organizy's quality gate and report it as one table. Use when the user types /check, asks "is everything green?", or before committing a feature. Runs frontend lint, typecheck, unit tests, format check and production build; add "backend" to also run pytest, ruff and black.
---

# /check: the quality gate, one table

Run the checks from CLAUDE.md and report them together, so a commit only happens on green.
Read-only: never fix, commit or push from here. If something fails, show the failure and stop.

## Frontend (always)
From `frontend/`, run every step even if another one fails (so the table is complete). Steps 1–4 run together in one
Bash command, then the build **alone** (it is heavy and shares `.next` with the typecheck):

1. `npm run lint`
2. `npm run typecheck`
3. `npm test` (Vitest: note the "Tests N passed" line)
4. `npm run format:check`
5. `npm run build` (note "Compiled successfully" or the first error)

```bash
L=$(mktemp -d); one(){ n=$1; shift; "$@" >"$L/$n.log" 2>&1; echo "$n exit=$?"; }
(one test npm test) & (one typecheck npm run typecheck; one format npm run format:check) & (one lint npm run lint) & wait
one build npm run build; echo "logs: $L"
```

A step is green only on `exit=0`; counts and errors are in `$L/<name>.log`. If a test times out in the parallel run, run
`npm test` again alone before reporting it red. If the PC is already busy (e2e or a build in another session), run them one by one.

## Backend (only when asked: `/check backend` or "all")
From `backend/`: `uv run pytest -q`, `uv run ruff check .`, `uv run black --check .`.
Needs the dev Postgres running (`docker compose -f docker-compose.dev.yml up -d`): `backend/tests/conftest.py` connects to the test database. If it is down, say so instead of reporting test failures.
Never read `.env` files; the tests use their own settings.

## Report
One table, then details only for what failed:

| Check | Result |
|---|---|
| Lint | ✅ / ❌ N problems |
| Typecheck | ✅ / ❌ N errors |
| Unit tests | ✅ N passed / ❌ N failed |
| Format | ✅ / ❌ N files |
| Build | ✅ / ❌ |

For each ❌: the first 10–20 relevant lines (file:line and message), and a one-line guess at the cause.
End with "All green, ready to commit." or "Not ready: fix the ❌ rows first."
