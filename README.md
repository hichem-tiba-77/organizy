# Organizy

[![CI](https://github.com/hichem-tiba-77/organizy/actions/workflows/ci.yml/badge.svg)](https://github.com/hichem-tiba-77/organizy/actions/workflows/ci.yml)

A single-user personal productivity app: **spaces → departments → tasks → steps**, a Today planner, recurring tasks, an ideas inbox and a People book. It's mainly an Android phone app, shipped as an installable PWA. It's also a DevOps portfolio project.

- Spec: [`docs/SPEC.md`](docs/SPEC.md) · approved design (data model, API, UI, decisions): [`docs/PROPOSAL.md`](docs/PROPOSAL.md)
- Status: **Phases 1–4 done** (backend, frontend PWA, Docker, GitHub Actions CI). Not deployed yet (Azure later).

## Screenshots

Phone first (412×915), light and dark follow the system setting. All data shown is fake (demo seed).

<p>
  <img src="docs/screenshots/home-phone-light.png" alt="Home on a phone, light theme: overdue, waiting and today's list" width="200">
  <img src="docs/screenshots/home-phone-dark.png" alt="Home on a phone, dark theme" width="200">
  <img src="docs/screenshots/space-phone-dark.png" alt="A space page on a phone, dark theme: tasks with progress and waiting pills" width="200">
  <img src="docs/screenshots/person-phone-light.png" alt="A person's profile on a phone: quick actions, contacts and work" width="200">
</p>

<p>
  <img src="docs/screenshots/home-desktop-light.png" alt="Home on desktop, light theme, with the sidebar of spaces" width="410">
  <img src="docs/screenshots/space-desktop-dark.png" alt="A space page on desktop, dark theme" width="410">
</p>

## Repository layout

```
backend/                 FastAPI app (Python 3.12, uv)
  app/
    api/routes/          thin HTTP layer (one router per area)
    services/            all business rules (progress, recurrence, pins, people...)
    models/              SQLAlchemy 2.0 models
    schemas/             Pydantic v2 request/response models
    core/                config, clock (time zone), db, security, storage
    cli.py               hash-password, seed base|demo
  alembic/               migrations
  tests/                 pytest: unit/ (pure rules) and api/ (HTTP, real Postgres)
frontend/                Next.js 16 PWA (TypeScript, Tailwind, shadcn/ui)
  src/app/               routes (App Router); /dev/preview and /design are dev-only
  src/components/        shared UI (ui/ = shadcn primitives)
  src/lib/api/           typed API client + generated OpenAPI types
  scripts/gen-api.mjs    regenerates the types from the backend code
backend/Dockerfile       API image (uv builder -> python:3.12-slim, non-root)
frontend/Dockerfile      web image (Next.js standalone -> node:24-alpine, non-root)
e2e/                     Playwright + axe end-to-end tests (run on the sandbox)
scripts/sandbox.py       throwaway stack with fake data on :3100 (e2e, user tests)
scripts/set_password.py  sets the real app's login password in .env (you run it)
mcp/                     read-only MCP server so Claude can read tasks (see mcp/README.md)
.github/workflows/       ci.yml (lint, tests, images, e2e) and security.yml (scans)
docker/postgres/init/    creates the test database on first start (dev stack)
docker-compose.yml       full stack: db, migrate, backend, frontend
docker-compose.dev.yml   PostgreSQL 17 only, for development
docs/                    spec, proposal, reviews, current plan (PLAN-2026-12-offline-homelab.md)
```

## Run everything with Docker

Requirements: Docker Desktop. Nothing else (no Python, no Node).

```bash
# 1. Config: copy the example, then set POSTGRES_PASSWORD (URL-safe) in .env
cp .env.example .env

# Every time you build: today's date reruns the images' OS security upgrade
# (otherwise the cached layer can keep a CVE that is already fixed).
# PowerShell: $env:SECURITY_REFRESH = (Get-Date).ToUniversalTime().ToString('yyyy-MM-dd')
export SECURITY_REFRESH=$(date -u +%F)

# 2. Login password: builds the backend image, asks for a password and prints
#    ADMIN_PASSWORD_HASH='...' (already in single quotes). Paste it into .env.
docker compose run --rm --no-deps --build backend python -m app.cli hash-password

# 3. Start everything
docker compose up -d --build
docker compose ps -a        # wait for "healthy"; migrate shows "Exited (0)"
```

Open **http://localhost:3000** and log in.

**Change the password later.** Run this in your own terminal (not through Claude Code's `!` prompt, whose input lands in the transcript; Claude never opens `.env`):

```bash
uv run --project backend python scripts/set_password.py   # asks twice, hidden
docker compose up -d backend                              # restart so the backend reads the new hash
```

It replaces the `ADMIN_PASSWORD_HASH` line in `.env` (same hash and single quotes as `app.cli hash-password`), keeps a dated copy `.env.bak-<time>` (gitignored) and writes atomically. It refuses a password on the command line (shell history would keep it). A local `fastapi dev` backend needs a restart too. Tests: `uv run --project backend pytest scripts -q`.

Devices already logged in stay logged in (sessions live in the database); only the login limiter's device cookies reset. **If the password leaked**, also end every session: `docker compose exec db psql -U organizy -d organizy -c "DELETE FROM auth_sessions;"`.

How it fits together:

```mermaid
flowchart LR
  B[Browser / phone] -->|":3000 (localhost only)"| F[frontend<br/>Next.js standalone]
  F -->|"/api, /health<br/>private network"| A[backend<br/>FastAPI + uvicorn]
  M[migrate<br/>alembic + seed base<br/>runs once] --> D[(db<br/>PostgreSQL 17)]
  A --> D
  A --- U[(uploads volume<br/>person photos)]
  D --- P[(pgdata volume)]
```

- **One public port.** Only the frontend is published (on `127.0.0.1`). It forwards `/api` and `/health` to `http://backend:8000` over the compose network, so the browser sees one origin (no CORS) and the database is never reachable from outside.
- **Start order:** `db` healthy → `migrate` applies migrations and runs `seed base` (it skips once spaces exist), then exits 0 → `backend` healthy → `frontend`. Migrations run in their own job so several backend replicas would never race (the same shape as an Azure Container Apps job later).
- **Small, non-root images.** Both Dockerfiles are multi-stage. The backend image holds only the locked venv and the app code (user `app`, uid 10001); the frontend image holds only Next's standalone server (user `node`). App files belong to root, so the running process can't change its own code. Both apply the OS security updates at build time, and the frontend image drops the unused npm/yarn. Compressed sizes: backend ~100 MB, frontend ~77 MB.
- **Health checks** in both Dockerfiles: the backend calls `GET /health` (which checks the database), the frontend fetches `/manifest.webmanifest`.
- **Data:** volumes `organizy_pgdata` and `organizy_uploads`. `docker compose down` keeps them; `down -v` **deletes them**. This stack does not share the dev database (`organizy-dev_pgdata`). To move your dev data over, `pg_dump` from the dev DB and `pg_restore` into this one.
- **Phone:** the session cookie is `Secure`, so a phone on the LAN can't log in over plain `http://`. Use `chrome://inspect` port forwarding to `localhost:3000` (see below), or HTTPS once it's deployed.
- **`BACKEND_URL` is a build argument** of the frontend image: Next.js writes its `/api` rewrite into the build.
- **Login rate limit (5/min) per device.** Behind the proxy every request has the frontend container's address, and a client's own `X-Forwarded-For` can't be trusted, so the limit is not per IP. A successful login gives the device a signed cookie (`organizy_device`, httpOnly, 1 year); attempts from a known device get their own bucket, everyone else shares one "anonymous" bucket. A stranger can burn the anonymous tries but can't lock your phone out. A new password invalidates all device cookies.
- Check it all in one go with **`/phase-check`** (a Claude Code skill): lint, tests, then a throwaway stack that is health-checked, smoke-tested and removed.

## Run on the homelab

Organizy runs 24/7 on a small Linux server, reachable only from my own devices through Tailscale (a private network).

```mermaid
flowchart LR
  main[push to main] --> ci[GitHub Actions] --> ghcr[(images on ghcr.io)]
  phone[phone: the installed app] -- "Tailscale, HTTPS" --> serve
  subgraph homelab
    serve[tailscale serve] --> frontend --> backend --> db[(Postgres)]
    deploy[deploy.sh<br/>every 10 min] -- new version --> frontend & backend
    backup[backup.sh<br/>every night] --> files[(14 backups)]
    health[health.sh<br/>every 5 min] -- down / back up --> telegram[Telegram]
  end
  ghcr -. pulled by .-> deploy
  files -- daily --> pc[PC: organizy-db-backups]
```

- **Install** (once, as a normal user in the `docker` group): `bash homelab/install.sh https://<machine>.<tailnet>.ts.net`. It clones this repo into `~/organizy/app`, makes `~/organizy/.env` with a random database password, starts the published images and turns the timers on.
- **HTTPS for the phone:** `sudo tailscale serve --bg 3000` (needs HTTPS certificates enabled in the Tailscale admin page). The login cookie is `Secure`, so plain http doesn't work.
- **Without a VPN (optional):** a Cloudflare Tunnel with Cloudflare Access, a login page that stands in front of the whole app. In this order, so the app is never open to everyone:
  1. `cloudflared tunnel route dns <tunnel> organizy.example.com` (the address answers 404 for now).
  2. Cloudflare dashboard, Zero Trust > Access controls > Applications: a self-hosted app for that hostname, policy *Allow* with only your email, session 1 month.
  3. A second one for the paths `manifest.webmanifest` and `icons/*`, policy *Bypass* for everyone: Chrome reads the app's name and icons without a login when it installs it.
  4. `ssh -t <server> '~/organizy/app/homelab/tunnel.sh organizy.example.com'`. It refuses if the login page isn't there.

  When that login expires, the app keeps working on its saved data, says so and offers "Log in"; changes made meanwhile are sent afterwards.
- **Password:** `ssh -t <server> '~/organizy/app/homelab/set-password.sh'`. Until then nobody can log in.
- **Deploys itself:** the server *asks* for new versions, so this public repo holds no key to it. `deploy.sh` waits until CI has published both images of a commit, backs up, starts them and checks `/health`. If they don't start it goes back to the previous version and sends an alert.
- **Backups:** every night, 14 kept, database and photos, each one checked. Prove one restores: `homelab/restore-check.sh` (also on the 1st of each month, or `/restore-check` in Claude Code). `pwsh -File scripts\pull-backups.ps1 -Server <user@host> -Install` copies them to the PC every day.
- **Restore for real:** `homelab/restore.sh <backup.dump>`. It backs up first, and keeps the replaced database under another name.
- **Alerts:** put `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` in `~/organizy/telegram.env` (mode 600). Without that file, alerts only go to the log.
- **Look inside:** `systemctl --user list-timers 'organizy-*'`, `journalctl --user -u organizy-deploy`, `docker logs organizy-backend-1`. The backend logs one JSON line per request; its `request_id` is also in the `X-Request-ID` response header. `/health` = up with its database, `/ready` = and its schema matches the code (both only inside the server's network, except `/health`).

## Git hooks (secret scan before each commit)

Once per clone: `scoop install lefthook gitleaks`, then `lefthook install`. Every commit is then scanned by gitleaks and
blocked if a staged change contains a secret (`lefthook.yml`). CI scans the whole history as well.

## Continuous integration

Every pull request and every push to `main` runs [`.github/workflows/ci.yml`](.github/workflows/ci.yml):

```mermaid
flowchart LR
  push[PR or push to main] --> changes
  changes["changes<br/>which parts changed?<br/>(dorny/paths-filter)"] --> backend & frontend & mcp
  mcp["mcp<br/>ruff · black · pytest (mocked API)"]
  backend["backend<br/>uv sync --locked · ruff · black · pytest<br/>(Postgres 17 service)"] --> docker
  frontend["frontend<br/>npm ci · eslint · tsc · vitest · prettier<br/>API types up to date"] --> docker
  docker["docker<br/>build both images<br/>(buildx + GHA cache)<br/>main: push to ghcr.io"]
  backend --> e2e
  frontend --> e2e
  e2e["e2e<br/>sandbox stack · Playwright<br/>phone + desktop · axe"]
  docker & e2e & mcp --> ok["ci-ok<br/>the one required check"]
```

- **Only what changed runs (PRs).** The `changes` job lists the PR's files and each job runs only if its part changed: a docs-only PR skips everything (about 30 s instead of about 6 min), a frontend-only PR skips `backend`. A job skipped by its `if:` counts as passed for the required checks (unlike `paths-ignore`, which would leave a required check waiting forever). Backend changes also run `frontend` (the API types come from the backend). A push to `main`, or any change to `ci.yml`, runs everything.
- **`backend` and `frontend` run in parallel** for fast feedback; **`docker`** builds the images and **`e2e`** runs the end-to-end suite once both pass (or were skipped because nothing they test changed), never after a failure.
- **Images on GHCR:** a push to `main` publishes `ghcr.io/hichem-tiba-77/organizy-backend` and `ghcr.io/hichem-tiba-77/organizy-frontend`, each tagged `sha-<short commit>` (never moves: deploy or roll back to an exact commit) and `main` (the latest `main` build), with OCI labels linking them to this repo. Pull requests build the same images but never log in or push. Only the `docker` job gets `packages: write`, and it logs in with the run's `GITHUB_TOKEN` (no personal token). The packages are **public on purpose**: they hold only code that is already public here (`.env` and `uploads/` never enter the build context), public packages are free, and private ones would exceed GitHub Free's 500 MB package quota on the first push.
- **No secrets in CI.** Every backend setting has a safe default; the tests use a throwaway Postgres service container.
- **Frontend/backend drift check:** the `frontend` job regenerates `schema.d.ts` from the backend code and fails if it differs from the committed file. Fix: `cd frontend && npm run gen:api`, then commit.
- **Caches:** uv and npm downloads, and Docker layers (`type=gha`), so a run with no dependency change is faster.
- **`main` is protected by one check, `ci-ok`.** It always runs last and fails if any job failed or was cancelled, or if `changes` didn't succeed. Requiring the jobs themselves would fail open: a job skipped because `changes` crashed also counts as passed. New jobs only need adding to `ci-ok`'s `needs`, not to branch protection.
- **`mcp`** lints and tests the read-only MCP server in [`mcp/`](mcp/README.md) (mocked API, no stack). It runs when `mcp/` changes and is part of `ci-ok`.
- **Security scans** ([`.github/workflows/security.yml`](.github/workflows/security.yml)) run on PRs, on `main` and every Monday: `pip-audit` and `npm audit` (dependencies), `gitleaks` (secrets in the whole history), Trivy (HIGH/CRITICAL in both images). They are not required for merging, so a CVE published today doesn't block an unrelated PR; a red scan gets its own fix PR. Image builds in CI pass today's date as `SECURITY_REFRESH`, so the OS upgrade step (`apt-get upgrade` / `apk upgrade`) reruns on the first build of each UTC day instead of staying frozen in the layer cache. Locally, `docker-compose.yml` passes `SECURITY_REFRESH` from your shell: `scripts/sandbox.py` (and so the `e2e` job) sets it to today; for the real app, set it before building (see the quick start; `docker compose up -d --build` keeps the volumes).
- **Claude on pull requests** ([`.github/workflows/claude.yml`](.github/workflows/claude.yml)): comment `@claude review this` on a PR or issue and Claude answers there. Only the repo owner's comments start it, it can read and comment but not push, and it isn't a required check. Pull requests from forks are skipped. It stays off until the token exists. To turn it on (uses your Claude subscription, no extra bill): run `claude setup-token`, approve in the browser, then `gh secret set CLAUDE_CODE_OAUTH_TOKEN` and paste the token when asked. No GitHub App is needed.
- **Dependabot** ([`.github/dependabot.yml`](.github/dependabot.yml)) opens weekly PRs for uv, npm, GitHub Actions and Docker base images; minor and patch updates are grouped into one PR per ecosystem.
- Read a failure from the terminal: `gh pr checks`, then `gh run view --log-failed`.

## Backend: run it locally

Requirements: [uv](https://docs.astral.sh/uv/) and Docker Desktop.

```bash
# 1. Config: copy the example; .env is gitignored
cp .env.example .env

# 2. Database (PostgreSQL 17 with a named volume)
docker compose -f docker-compose.dev.yml up -d

# 3. Dependencies and schema
cd backend
uv sync
uv run alembic upgrade head

# 4. Login password: prints ADMIN_PASSWORD_HASH='...'. Paste that line into .env
uv run python -m app.cli hash-password

# 5. First-run data (each command runs once, then skips)
uv run python -m app.cli seed base   # your spaces, departments and starter tasks
uv run python -m app.cli seed demo   # 3 FAKE people, only when SEED_DEMO=true

# 6. Start the API (http://127.0.0.1:8000; docs at /docs when API_DOCS=true in .env)
uv run fastapi dev app/main.py
```

The API docs are off by default (they list every route); set `API_DOCS=true` in `.env` to use `/docs` locally. There, call `POST /api/auth/login` first. The session cookie is `Secure`, so use a browser on `localhost` (browsers treat it as a secure origin).

### Tests and lint

```bash
cd backend
uv run pytest                                   # needs the dev database running
uv run ruff check . && uv run black --check .
```

Tests run against the separate `organizy_test` database. The schema is built by the Alembic migrations, so every run tests the migrations too. Each test runs inside a rolled-back transaction. "Now" comes from an injected fake clock, so date rules (overdue, birthdays, recurrence, time zone) are deterministic.

## Frontend: run it locally

Requirements: Node.js 24.15+ and the backend running (see above).

```bash
cd frontend
npm install
npm run dev            # http://localhost:3000, proxies /api to http://127.0.0.1:8000
```

- `BACKEND_URL` changes where `/api` is forwarded (default `http://127.0.0.1:8000`).
- Open the app at `http://localhost:3000`, not `127.0.0.1:3000`: the backend's CSRF check only accepts the origins in `ALLOWED_ORIGINS`.
- `npm run gen:api` regenerates `src/lib/api/schema.d.ts` from the FastAPI schema. It imports the backend code through uv, so no server needs to run. Run it after every backend schema change.
- Checks: `npm run lint && npm run typecheck && npm test && npm run format:check`.

### Live preview while building

- **`/dev/preview`**: Android phone frames (412 × 915) side by side, each with its own light/dark switch and a zoom slider. They hot-reload as files change.
- **`/design`** (from Phase 2 step 2): every design token and component in both themes.
- **On a real Android phone over USB:** turn on USB debugging, open `chrome://inspect` on the PC → *Port forwarding* → `3000` → `localhost:3000`, then open `localhost:3000` on the phone. The phone treats it as localhost, so the secure session cookie works and the app can be installed.

### Offline

The installed app opens without a network, or with the server off, and shows its last data: a service worker
([`frontend/public/sw.js`](frontend/public/sw.js)) keeps the app itself, and the query cache is saved in IndexedDB (deleted on logout).
A bar says how old the data is. Everyday changes made offline are kept on the device and sent in order when the server is back. It only runs in production builds: try it on the sandbox by stopping its frontend container.

## Testing

| Level | Tool | Where it runs | Command |
|---|---|---|---|
| Backend unit + API | pytest on real Postgres (`organizy_test`), coverage floor | CI `backend` | `cd backend && uv run pytest --cov` |
| Frontend unit + components | Vitest + Testing Library, coverage floors | CI `frontend` | `cd frontend && npm run test:coverage` |
| End-to-end | Playwright, phone 412×915 first, `@desktop` specs at 1440×900 | CI `e2e` | see below |
| Accessibility + screenshots | axe (WCAG A/AA) on every screen, light and dark, inside the e2e run | CI `e2e` | same |
| Whole stack | throwaway compose stack, health + smoke calls | local | `/phase-check` (Claude Code skill) |
| Security | pip-audit, npm audit, gitleaks, Trivy | `security.yml` | see Continuous integration |

**The sandbox.** E2E tests and usability tests never touch real data. They run on a separate copy of the stack with fake people only (compose project `organizy-e2e`, http://localhost:3100):

```bash
uv run --project backend python scripts/sandbox.py up      # build + start; reset | status | stop | destroy
cd e2e && npm ci && npx playwright install chromium
npx playwright test          # report: npm run report
```

The e2e config refuses port 3000 (the real app). Safety nets: pytest stops unless the database name ends in `_test`, and a Claude Code hook blocks commands that would delete the real volumes.

## Environment variables

All of them are documented in [`.env.example`](.env.example). The main ones:

| Variable | Default | Purpose |
|---|---|---|
| `DATABASE_URL` | — | SQLAlchemy URL (`postgresql+psycopg://...`); built by compose in Docker |
| `TEST_DATABASE_URL` | — | database used by pytest |
| `TZ` | `Africa/Algiers` | time zone for "today", overdue, nudges, birthdays |
| `WEEK_START` | `sunday` | first day of the week for Home's "This week" |
| `ADMIN_PASSWORD_HASH` | empty (no login) | argon2id hash from `app.cli hash-password`, in **single quotes** |
| `SESSION_TTL_DAYS` | `30` | sliding session lifetime |
| `ALLOWED_ORIGINS` | `http://localhost:3000` | origins allowed to send mutations (CSRF check); must include the URL you open |
| `UPLOADS_DIR` | `<repo>/uploads` | person photos (`/data/uploads`, a volume, in Docker) |
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` | `organizy` | database login, used by both compose files; keep the password URL-safe |
| `APP_PORT` | `3000` | host port of the Docker stack (`docker-compose.yml`) |
| `SEED_DEMO` | `false` | lets `seed demo` add fake people. Dev only, never prod |

## Backend design in short

- **Layers:** routers only parse and serialize. Every rule lives in `app/services`: progress (round-half-up, auto-done only on the step check that reaches 100), status transitions, recurrence (daily, weekdays, monthly with day 31 falling on the month's last day), pins, birthdays (Feb 29 shown on Feb 28) and person deletion.
- **Time:** every date comes from `core/clock.py` in the configured time zone. Ruff's `DTZ` rules forbid calling `datetime.now()` or `date.today()` directly.
- **Auth:** one password (argon2id hash from env). A login creates a random session token. Only its SHA-256 hash is stored, and the cookie is httpOnly, Secure and SameSite=Lax with a 30-day sliding expiry. Login is rate-limited to 5 per minute. Mutations need an allowed `Origin`. Everything under `/api` is protected by default (a test checks every route), except `GET /health` and `POST /api/auth/login`.
- **Photos:** at most 5 MB, JPEG/PNG/WebP checked by decoding, re-encoded so EXIF and GPS are stripped, 512 px max. They are served only through a protected route with ETag caching. Storage sits behind an interface, so Azure Blob Storage can replace local disk later.
- **API areas:** auth, spaces and departments, tasks and steps (recurrence, people links), agenda (Today, pins, carry-over, day overview), events, ideas (convert to task), people (contacts, family, tags, custom fields, contact log, photo), dashboard, search (pg_trgm, typo-tolerant). The full list is in `/docs` (with `API_DOCS=true`). Request bodies over 6 MB are refused with 413 before they are read.

## Privacy

People data is real personal data. It lives only in your database, behind login, never in the repo. Seeds and tests use fake people only (`example.com` emails, 555-01xx phone numbers).
