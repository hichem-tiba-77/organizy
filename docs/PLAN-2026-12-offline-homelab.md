# Plan: finish Organizy's open items + offline mode + homelab deployment

Tick each box when the step is done and tested (approved 2026-12-20).

## Context
Hichem wants one plan for everything still open on Organizy:
- the open boxes in `NEXT_SESSION.md` (PR #73, `set_password.py`, real-phone Back test, B10 follow-up);
- **"step 6"**: read as item 6 of `docs/REVIEW-2026-12-14.md` Part 3, "Claude Code GitHub Actions" (`@claude` on a PR, the last Phase 4 learning item). Items 1, 2 there are done; 3 (Azure) is replaced by the homelab; 4 (backups) and 5 (observability) are folded in below; 7 (product v1.1) stays out.
- what we just discussed: **offline mode** (Level 1 offline reading + Level 2 queued changes) and **deploying to the homelab**, reachable from the phone anywhere, with backups and a down alert.

Goal: Organizy runs 24/7 on the homelab, opens and works on the phone even when the homelab is off, and syncs when it's back. No real data is ever lost.

State checked (2026-12-20): `main` at d37b7e0; PR #73 open, 8/8 checks green (may need a rebase); worktree `scratchpad\f5` still exists; `scripts/set_password.py` untracked (committed in A3); no service worker; all primary keys are UUIDs (`backend/app/models/_mixins.py:10`), so the phone can create IDs offline; compose services already `restart: unless-stopped`; GHCR images published on every merge to `main`.

How every phase runs (project rules): one branch per feature, failing tests first for rules, `/check backend`, `code-reviewer` + `ui-reviewer` subagents before each commit, PR, CI green, squash-merge, back to `main`. Sandbox / `*_test` DBs only. **Stop at the end of each phase** so Hichem can test, with a recap ("Claude Code features used" + one tip).

## Time estimate
| Phase | What | Time |
|---|---|---|
| A | Close open items | 1–2 h |
| B | "Step 6": `@claude` on GitHub PRs | ~1 h (+10 min Hichem) |
| C | Offline reading | 3–5 h |
| D | Homelab deploy + backups + alert + auto-deploy | 5–8 h |
| E | Offline changes (queue + sync) | 6–10 h |
| **Total** | | **16–26 h ≈ 6–9 sessions ≈ 1.5–2 weeks** |

Hichem's own part: about 1 h spread out. Ranges depend on the homelab (unknown hardware/network), the offline queue's edge cases, and ~10 min of CI per PR (12–15 PRs).

---

## Phase A: close the open items (1–2 h)
- [x] A1. PR #73 (F5 file splits): rebase on `main`, re-run checks, squash-merge (done 2026-12-20: PR #73 merged as a72b617, all 8 checks green)
- [x] A2. Remove the `f5` worktree (`git worktree remove --force`) (done 2026-12-20; main node_modules checked intact)
- [x] A3. `docs:` PR: commit `scripts/set_password.py` + README "Change the password later" section + tests (`scripts/test_set_password.py`) (Hichem runs it; Claude never opens `.env`) (done 2026-12-20, script tested on a fake .env)
- [x] A4. README / CLAUDE.md drift check; stop the sandbox if idle (done 2026-12-20: no broken paths; added plan pointer + format hook line to CLAUDE.md; sandbox already stopped)
- [x] A5. Phase A recap + stop (done 2026-12-20: recap given, Phase A closed)
- (B10 `VALIDATE CONSTRAINT` moves to Phase D: it needs the real DB, after a backup)

## Phase B: "step 6", Claude Code GitHub Actions (~1 h)
- [x] B0. Faster CI (added 2026-12-20, PR #76 took ~6 min for one checkbox): `changes` job with `dorny/paths-filter`, each job runs only if its files changed (skipped = passes the required check), push to `main` runs all; verify with a docs-only PR. Also: checkbox ticks ride along in the next real PR, no PR just for a tick (done: docs-only PRs #81 and #82 skipped the heavy jobs, ~20 s)
- [x] B1. Read the current `anthropics/claude-code-action` README (Context7)
- [x] B2. Add `.github/workflows/claude.yml`: `@claude` in PR/issue comments, least-privilege permissions, pinned version
- [x] B3. Document it in CLAUDE.md (CI section) + README
- [ ] B4. *Hichem:* `claude setup-token`, then `gh secret set CLAUDE_CODE_OAUTH_TOKEN` (no GitHub App: the run's own token posts the answers)
- [ ] B5. Test: tiny docs PR + comment `@claude review this`
- [ ] B6. Phase B recap + stop

## Phase C: offline Level 1, offline reading (3–5 h)
- [x] C1. Spec change: new decision row in `docs/PROPOSAL.md` + update "out of scope" in `docs/SPEC.md` (offline reading + queued changes now in scope)
- [x] C2. Check Serwist (`@serwist/next`) supports Next 16 (Context7); fallback = small hand-written `public/sw.js` (done: the fallback; why in decision 40)
- [x] C3. Service worker: cache app shell, JS/CSS, fonts, icons; never cache `/api/auth/*` or authed photos
- [x] C4. Persist the TanStack Query cache to IndexedDB (`@tanstack/react-query-persist-client` + `@tanstack/query-async-storage-persister` + `idb-keyval`) in `frontend/src/lib/query.ts`; long `gcTime` (7 days); buster = app version; cleared on logout
- [x] C5. Offline banner "Offline: showing your last data from <time>" (tokens, both themes, phone first)
- [x] C6. Vitest tests: persister setup + banner
- [x] C7. e2e spec (`e2e-writer` agent) with `context.setOffline(true)`: load Home/Today/a person → offline → reload → data still shows
- [x] C8. Phone-size screenshots (light + dark), reviewers, PR, merge
- [x] C9. Phase C recap + stop
- Deps added (approved with this plan; no Serwist in the end): `@tanstack/react-query-persist-client`, `@tanstack/query-async-storage-persister`, `idb-keyval`

## Phase D: deploy to the homelab (5–8 h)
- [x] D0. *Hichem:* give homelab hardware/OS + SSH access from this PC (done: "Fors", ThinkPad, Ubuntu 26.04, 4 cores, 7 GB; SSH works) (Proxmox → small Debian/Ubuntu VM or LXC with Docker)
- [x] D1. Install Docker on the homelab, Docker starts on boot
- [x] D2. `docker-compose.homelab.yml`: pull `ghcr.io/hichem-tiba-77/organizy-{backend,frontend}:main`, same volume names, `restart: unless-stopped`; `.env.example` updated (names only)
- [ ] D3. *Hichem:* log into Tailscale on the phone (the homelab is logged in)
- [x] D4. *Hichem:* one click to allow Serve on the tailnet (`sudo tailscale serve --bg 3000` on the server prints the link), then run it again. `tailscale serve` → HTTPS on a `*.ts.net` name; set `BACKEND_URL` / cookie settings for that host
- [x] D5. Backup the PC's real DB: `pg_dump` → `organizy-db-backups\organizy-pre-homelab-<date>.dump` + copy `organizy_uploads`
- [x] D6. Restore on the homelab; compare row counts per table (PC stack stays untouched until Hichem confirms)
- [x] D7. *Hichem:* `ssh -t <server> '~/organizy/app/homelab/set-password.sh'`
- [x] D8. B10 follow-up: count rows breaking the 3 NOT VALID checks; fix if any; `VALIDATE CONSTRAINT` migration (backup first)
- [x] D9. Nightly backups: timer on the homelab, `pg_dump` + uploads tar, keep 14, copied off the box (PC `organizy-db-backups\` over Tailscale, or Drive)
- [x] D10. `/restore-check` skill: restore the latest dump into a throwaway `*_restore_test` DB, count rows; run once now, monthly after
- [ ] D11. (script and timer run; needs `~/organizy/telegram.env` from Hichem.) Down alert: check `/health` from outside, send to Hichem's own Telegram through Bibo's bot
- [x] D12. Not needed any more (see D13)
- [x] D13. Changed: the server pulls new versions itself (`homelab/deploy.sh`, timer), so the public repo holds no key to it. Was: `deploy` job in `ci.yml` after `docker` on push to `main`: `tailscale/github-action` + SSH `docker compose pull && up -d`, then poll `/health` (not a required check)
- [x] D14. Observability lite: JSON logs with request ID, `/ready` (DB reachable) next to `/health`
- [ ] D15. *Hichem:* BIOS "power on after power loss" (optional UPS)
- [x] D16. README "Run on the homelab" section + architecture diagram update
- [ ] D17. Phone test: install the PWA from the homelab URL
- [ ] D18. Phase D recap + stop

## Phase E: offline Level 2, queued changes (6–10 h)
- [x] E1. Backend tests first: create with a client `id` → row has that id; same id again → returns the existing row (idempotent replay)
- [x] E2. Optional client `id` (UUID) on create schemas (`TaskCreate`, `StepCreate`, `IdeaCreate`, `PinCreate`, `EventCreate`, `NoteCreate`, `ContactLogCreate`, `PersonCreate`…), logic in `backend/app/services`
- [x] E3. Regenerate API types (`npm run gen:api`)
- [x] E4. Move mutations to `queryClient.setMutationDefaults(...)` so paused changes resume after an app restart (changed: an outbox of plain requests instead of paused mutations; why in decision 41)
- [x] E5. Persist paused mutations (Phase C persister); `resumePausedMutations()` when back online; replay in order (`scope` per entity so steps wait for their task)
- [x] E6. Queued offline: add/edit/check task and step, pin/unpin/reorder Today, add idea, note, contact log, occurrence check
- [x] E7. Online-only (disabled with a hint offline): login, photo upload, permanent deletes, space archive, "move unfinished to tomorrow"
- [x] E8. Sync badge "3 changes waiting to sync" + "Synced" toast; a failed replay (e.g. 404) shows one clear toast and drops that change
- [x] E9. Vitest: pause, persist, resume, order, failure
- [x] E10. e2e: offline → check a step + add a task with a step → reload → online → server has both, progress correct
- [x] E11. `user-tester` persona run on the sandbox; fix findings
- [x] E12. Phase E recap + stop

## Final check
- [ ] F1. Homelab off → app opens on the phone with data → check a step, add a task → homelab on → changes on the server and on the PC
- [ ] F2. Real-phone Back gesture test (*Hichem*)
- [x] F3. `NEXT_SESSION.md` + README + CLAUDE.md up to date

---

## Critical files
- `frontend/src/lib/query.ts`, `frontend/src/lib/api/client.ts`, `frontend/src/app/manifest.ts`, `frontend/next.config.*`, `frontend/src/features/*/api.ts`
- `backend/app/schemas/*.py`, `backend/app/services/*`, `backend/app/main.py`
- `docker-compose.homelab.yml` (new), `.github/workflows/ci.yml`, `.github/workflows/claude.yml` (new), `.env.example`
- `docs/SPEC.md`, `docs/PROPOSAL.md`, `README.md`, `CLAUDE.md`, `NEXT_SESSION.md`

## Verification
- Every PR: `/check backend` green, new tests failed first then pass, reviewers run, all four required CI jobs green.
- C/E: offline e2e specs pass on `/sandbox` and in CI; phone screenshots of banner and sync badge in both themes.
- D: `/health` + `/ready` over the Tailscale URL from the phone; PWA installs; row counts match the dump; `/restore-check` passes; stopping the backend sends a Telegram alert; a tiny merged PR updates the homelab.
- Final: step F1 above passes.
