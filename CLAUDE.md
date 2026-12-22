# Organizy

Single-user personal productivity app (only me): spaces → departments → tasks → steps, a Today planner, recurring tasks, an ideas inbox and a People book. It covers Horizon's Club, Yacine Academy (Instagram, Club), my studies, my career and personal contacts. It is also a DevOps portfolio project.

- Spec (source of truth): docs/SPEC.md. Not auto-loaded (it costs ~8k tokens per session): read the section you need before building or changing a feature (Core structure, Progress and status rules, Features 1–8, Dates and time zone, UI/UX, DevOps, Out of scope). The rules every change needs are in "Architecture rules" below.
- Approved proposal (data model, API, UI plan, decisions 1–31, phase plan): docs/PROPOSAL.md. Read the relevant section before starting a feature.
- Ask before deviating from either.
- Current work plan (Phases A–E: open items, `@claude` on PRs, offline mode, homelab deploy): docs/PLAN-2026-12-offline-homelab.md. Tick each box when its step is done and tested.

## Stack
- Backend: FastAPI · Python 3.12 · SQLAlchemy 2.0 (sync, psycopg 3) · Pydantic v2 · Alembic · PostgreSQL 17 · uv
- Frontend: Next.js App Router (TypeScript) · Tailwind · shadcn/ui · lucide-react · Motion · dnd-kit · cmdk · sonner · TanStack Query
- Monorepo: `backend/`, `frontend/`, `docker-compose*.yml`, `.github/workflows/`

## Commands
- DB (dev): `docker compose -f docker-compose.dev.yml up -d`
- Backend: `cd backend && uv run fastapi dev app/main.py`
  - tests: `uv run pytest` (coverage: `uv run pytest --cov`, floor `fail_under` in pyproject; CI always runs it)
  - lint: `uv run ruff check . && uv run black --check .`
  - migrations: `uv run alembic revision --autogenerate -m "..."`, then `uv run alembic upgrade head`
- Frontend: `cd frontend && npm run dev`
  - checks: `npm run lint` · `npm run typecheck` · `npm test` (coverage: `npm run test:coverage`, floors in `vitest.config.mts`)
  - regenerate API types: `npm run gen:api`
- Full stack (Phase 3+): `docker compose up -d --build` → http://localhost:3000 (own volumes `organizy_pgdata`/`organizy_uploads`, separate from the dev DB). `down -v` wipes them: never on real data.
  - `/phase-check`: lint + tests + a throwaway stack (`-p organizy-check`, port 3300) health- and smoke-tested, then removed
  - `frontend` `BACKEND_URL` is a build arg (Next bakes rewrites at build time)
- CI (Phase 4+): `.github/workflows/ci.yml` runs `backend` + `frontend` in parallel, then `docker` (builds both images; on push to `main` only, publishes them to GHCR as `ghcr.io/hichem-tiba-77/organizy-{backend,frontend}`, tags `sha-<short>` + `main`, login with `GITHUB_TOKEN`; packages public on purpose: free, and only public code inside) and `e2e` (Playwright on a sandbox), on every PR and push to `main`. On PRs a `changes` job (`dorny/paths-filter`) skips jobs whose files didn't change (a skipped job passes the required check; never use `paths-ignore` for required jobs: they would wait forever); anything but a PR, or a `ci.yml` change, runs all. Read failures with `gh run view --log-failed`. `main` requires one check, `ci-ok` (last job; fails if any job failed/was cancelled or `changes` didn't succeed); add new jobs to its `needs`.
  - `.github/workflows/security.yml`: `deps` (pip-audit, npm audit), `secrets` (gitleaks, full history), `images` (Trivy) on PRs, `main` and weekly (Mon). Not required for merging (new CVEs must not block unrelated PRs): fix a red one in its own PR. Image builds pass `SECURITY_REFRESH=<today>` so the OS-upgrade layer reruns daily (a cached layer kept a fixed CVE); compose passes it from the shell (sandbox.py sets it); set it (UTC date) before rebuilding the real app.
  - `.github/workflows/claude.yml`: `@claude` in a PR/issue comment (owner only, read + comment, action pinned to a commit). Off until the secret `CLAUDE_CODE_OAUTH_TOKEN` exists; never required for merging
  - Before a commit: `lefthook.yml` runs gitleaks on the staged changes (once per clone: `lefthook install`). Never bypass it for a real secret; a fake one in a test gets `gitleaks:allow` on its line
  - pin `astral-sh/setup-uv` to an exact version (`@v10` failed to resolve on the runner)
  - Dependabot (`.github/dependabot.yml`): weekly PRs, minor+patch grouped; merge them only when CI is green
- Homelab (`homelab/`, README "Run on the homelab"): the server pulls each new `main` by itself (`deploy.sh`, every 10 min; images `sha-<commit>`), so **merging to `main` deploys to the real app**. `~/organizy` there holds `.env`, `backups/`, `app/` (a clone: never edit it by hand). `/restore-check` proves a backup restores. The scripts run on Linux: keep LF and `bash -n` them; try changes with another `ORGANIZY_HOME` + `COMPOSE_PROJECT_NAME`.
- Sandbox (fake data, for e2e and user-testers): `/sandbox` → `scripts/sandbox.py up|reset|status|stop|destroy`, compose project `organizy-e2e` on http://localhost:3100, password in `.sandbox/password`. Port 3000 is the REAL app.
- E2E (Playwright + axe, sandbox only): `/sandbox up`, then `cd e2e && npx playwright test` (phone 412×915; `@desktop` specs also at 1440×900; report: `npm run report`). Refuses port 3000. CI job `e2e` runs the same on a fresh sandbox. New flows: the `e2e-writer` agent
- MCP server (`mcp/`, own uv project, read-only tools `organizy_*`): `cd mcp && uv run pytest -q`; Claude Code: `claude mcp add organizy -e ORGANIZY_PASSWORD_FILE=<repo>/.sandbox/password -- uv run --project <repo>/mcp organizy-mcp`. Defaults to the sandbox; refuses port 3000 unless `ORGANIZY_ALLOW_REAL=1` (see `mcp/README.md`)
- Safety nets: `tests/db_guard.py` stops pytest unless the DB name ends in `_test`; the PostToolUse hook `.claude/hooks/format_python.py` runs ruff + black on each edited backend file; the PreToolUse hook `.claude/hooks/guard_volumes.py` blocks any command that would delete non-throwaway volumes (tests: `uv run --project backend pytest .claude/hooks`)
- Real password: `scripts/set_password.py` (the user runs it in their own terminal; never pass the password as an argument or through `!`). Tests: `uv run --project backend pytest scripts -q`
- Quality gate: `/check` (skill: frontend lint, typecheck, tests, format, build in one table; `/check backend` adds pytest, ruff, black); `/goodnight` writes the local `NEXT_SESSION.md` handoff (gitignored)
- Agents (`.claude/agents`): `code-reviewer` and `ui-reviewer` before each commit; `test-writer` to add tests for a module; `e2e-writer` to add a Playwright flow; `user-tester` uses the app as a persona on the sandbox and reports usability feedback (run several in parallel)

## Android-first
- Organizy is mainly an Android phone app, delivered as an installable PWA (Chrome WebAPK). It is not a native app.
- Design every screen at phone size first (412×915), then adapt it for desktop.
- Android details:
  - the back gesture closes sheets
  - safe areas and theme-color
  - manifest shortcuts and a share target into Ideas
  - haptics
  - touch targets of at least 48dp
- Live preview while building: `npm run dev` (hot reload), the `/dev/preview` phone frames, and the real phone through chrome://inspect port forwarding. Show a phone-size screenshot after each screen.

## Architecture rules
- Business rules live in `backend/app/services`, never in routers or the frontend.
- "Today" and all dates come from `app/core/clock.py` (TZ from env, default Africa/Algiers). Never call `date.today()` or `datetime.now()` directly.
- Progress is computed server-side only (round-half-up). Clients never send it.
  - Auto-done fires only when checking a step takes progress from below 100 to 100.
- Pin "done" is derived from its task or step. Recurring occurrences are computed; a row is written only when one is checked.
- Status and kind fields are text + CHECK constraints, not Postgres enums.
- The frontend calls the API only through `src/lib/api` with generated OpenAPI types. Mutations are optimistic (TanStack Query).
- UI:
  - no tables, grids or admin-panel look; use cards and lists
  - design tokens only (no raw hex), with both themes designed properly
  - respect reduced motion
  - red only for overdue / late nudges, amber for waiting, green for done

## Privacy
- People data is real personal data. Never put real names, emails or phones in code, seeds, tests, fixtures, screenshots or commit messages. Fake people only (example.com).
- Never read or print `.env` files or secrets.

## Workflow
- I'm learning Claude Code: briefly explain each decision and name the Claude Code feature we're using.
- One feature per branch, small Conventional Commits (`feat(tasks): ...`). Show me the diff before committing.
- After committing: push, open the PR and merge it yourself (squash, delete the branch), then switch to `main` and pull. Don't ask or tell me first. Only merge when tests and lint pass (and CI is green, once CI exists).
- Write failing tests first for business rules, then implement.
- Stop at the end of each phase (and each feature) so I can test. End each phase with a recap: "Claude Code features used" + one tip.
- Ask before adding a dependency or changing the stack.
