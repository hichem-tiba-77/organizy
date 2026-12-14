---
name: sandbox
description: Start, reset, check or remove Organizy's SANDBOX (throwaway Docker stack with fake data on http://localhost:3100). Use when the user types /sandbox, before e2e tests (Playwright), before running user-tester agents, or when someone needs a safe copy of the app to click around. Never touches the real data.
---

# /sandbox: a safe copy of Organizy with fake data

The sandbox is the normal `docker-compose.yml` stack under its own compose project
**`organizy-e2e`**: its own containers and volumes (`organizy-e2e_*`), database
`organizy_e2e`, app on **http://localhost:3100**. Data = seed base + 3 fake people.
The real stack (`organizy`, port 3000) and the dev DB (`organizy-dev`) are never touched.

## Commands (from the repo root)
`uv run --project backend python scripts/sandbox.py <action>`

| Action | What it does |
|---|---|
| `up` | build + start (keeps existing sandbox data), new password |
| `reset` | wipe the sandbox volumes, start fresh, new password |
| `status` | containers, `/health`, password file present? |
| `stop` | stop containers, keep data |
| `destroy` | remove containers, volumes and images (`organizy-e2e*` only) |

- `/sandbox` alone → `status`; if it is not up → `up`.
- First build takes ~3–4 min; later ones ~30 s.
- Docker Desktop must be running.

## Login
A random password is made on every `up`/`reset` and written to `.sandbox/password`
(gitignored). Never print it in chat; tell agents and scripts to read the file
(Playwright reads it automatically; `E2E_PASSWORD` overrides it).

## After `up`
- E2E tests: `cd e2e; npx playwright test` (base URL http://localhost:3100).
- User testing: start `user-tester` agents and tell them the sandbox is up.

## Report
One line: "Sandbox up at http://localhost:3100 (N s), password in `.sandbox/password`",
or the failing step with the last 20 log lines (`docker compose -p organizy-e2e logs --tail 20`).
