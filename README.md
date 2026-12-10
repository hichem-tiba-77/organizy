# Organizy

A single-user personal productivity app: **spaces → departments → tasks → steps**, a Today planner, recurring tasks, an ideas inbox and a People book. It's mainly an Android phone app, shipped as an installable PWA. It's also a DevOps portfolio project.

- Spec: [`docs/SPEC.md`](docs/SPEC.md) · approved design (data model, API, UI, decisions): [`docs/PROPOSAL.md`](docs/PROPOSAL.md)
- Status: **Phase 1 (backend) done.** Phase 2 (Next.js frontend), Phase 3 (Docker) and Phase 4 (CI) are next.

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
docker/postgres/init/    creates the test database on first start
docker-compose.dev.yml   PostgreSQL 17 for development
docs/                    spec and proposal
```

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

# 6. Start the API (http://127.0.0.1:8000, docs at /docs)
uv run fastapi dev app/main.py
```

In `/docs`, call `POST /api/auth/login` first. The session cookie is `Secure`, so use a browser on `localhost`, or the HTTPS dev proxy that Phase 2 adds.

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

## Environment variables

All of them are documented in [`.env.example`](.env.example). The main ones:

| Variable | Default | Purpose |
|---|---|---|
| `DATABASE_URL` | — | SQLAlchemy URL (`postgresql+psycopg://...`) |
| `TEST_DATABASE_URL` | — | database used by pytest |
| `TZ` | `Africa/Algiers` | time zone for "today", overdue, nudges, birthdays |
| `WEEK_START` | `sunday` | first day of the week for Home's "This week" |
| `ADMIN_PASSWORD_HASH` | empty (no login) | argon2id hash from `app.cli hash-password`, in **single quotes** |
| `SESSION_TTL_DAYS` | `30` | sliding session lifetime |
| `ALLOWED_ORIGINS` | `http://localhost:3000` | origins allowed to send mutations (CSRF check) |
| `UPLOADS_DIR` | `<repo>/uploads` | person photos (a mounted volume in Docker) |
| `SEED_DEMO` | `false` | lets `seed demo` add fake people. Dev only, never prod |

## Backend design in short

- **Layers:** routers only parse and serialize. Every rule lives in `app/services`: progress (round-half-up, auto-done only on the step check that reaches 100), status transitions, recurrence (daily, weekdays, monthly with day 31 falling on the month's last day), pins, birthdays (Feb 29 shown on Feb 28) and person deletion.
- **Time:** every date comes from `core/clock.py` in the configured time zone. Ruff's `DTZ` rules forbid calling `datetime.now()` or `date.today()` directly.
- **Auth:** one password (argon2id hash from env). A login creates a random session token. Only its SHA-256 hash is stored, and the cookie is httpOnly, Secure and SameSite=Lax with a 30-day sliding expiry. Login is rate-limited to 5 per minute. Mutations need an allowed `Origin`. Everything under `/api` is protected by default (a test checks every route), except `GET /health` and `POST /api/auth/login`.
- **Photos:** at most 5 MB, JPEG/PNG/WebP checked by decoding, re-encoded so EXIF and GPS are stripped, 512 px max. They are served only through a protected route with ETag caching. Storage sits behind an interface, so Azure Blob Storage can replace local disk later.
- **API areas:** auth, spaces and departments, tasks and steps (recurrence, people links), agenda (Today, pins, carry-over, day overview), events, ideas (convert to task), people (contacts, family, tags, custom fields, contact log, photo), dashboard, search (pg_trgm, typo-tolerant). The full list is in `/docs`.

## Privacy

People data is real personal data. It lives only in your database, behind login, never in the repo. Seeds and tests use fake people only (`example.com` emails, 555-01xx phone numbers).
