---
name: goodnight
description: End-of-day handoff for Organizy. Use whenever the user says they are going to sleep, stopping for the night, done for today, or says good night. Writes tomorrow's ready-to-paste session-start prompt to NEXT_SESSION.md at the repo root.
---

# Goodnight: write tomorrow's session-start prompt

The user is stopping for the day. Leave a file they can open tomorrow morning and paste
into a fresh `claude` session, so the next session starts with exactly the right context.

## 1. Check where we are (read-only)
- `git status --short`, `git branch --show-current`, `git log --oneline -5`
- `gh pr list --state open`
- Find the next step in `docs/PROPOSAL.md` §5 (phase-by-phase build plan), comparing it with
  the merged commits (`feat(backend): ... (Phase N, feature M)`).
- Note anything left hanging: uncommitted changes, an unmerged branch or PR, failing
  tests, a question the user hasn't answered yet.

Don't commit, push or merge anything here. If work is uncommitted, say so in the file and
in your reply. CLAUDE.md still requires showing the diff before committing.

## 2. Write `NEXT_SESSION.md` (overwrite it; it is gitignored)

Use this structure:

````markdown
# Next session: <weekday, date of tomorrow>

## Where we stopped
- <last merged feature / current branch, 1–3 bullets>
- <anything left hanging, or "Nothing pending: main is clean and up to date.">

## Morning checklist
1. Start Docker Desktop (the dev database runs in it).
2. Open a terminal in C:\Users\azrhi\Documents\Claude\Projects\organizy and run `claude` (a fresh session; no /clear needed).
3. Paste the prompt below.

## Prompt to paste
```
<the prompt>
```

## Decisions to think about
- <open choices for this feature, each with Claude's recommendation; or "None.">
````

The prompt itself must follow the project's prompt style:
- It starts with "Good morning." and a setup step: make sure `main` is up to date, start
  the dev DB (`docker compose -f docker-compose.dev.yml up -d`) and run the tests. If
  something was left hanging, it resolves that first.
- One feature, named as "Phase N, feature M: <name>".
- `@` references to the exact docs sections and existing files the feature needs.
- The branch name (`feat/<name>`).
- Acceptance criteria as a bulleted list of checkable outcomes, taken from PROPOSAL.md
  and SPEC.md (never invented). Pre-fill any decision the user already made in
  conversation.
- The standing constraints: ask before adding dependencies (name the likely ones), failing
  tests first for business rules (shown red, then green), show the diff before committing,
  then stop.
- If the next step starts a new phase, ask for that phase's Claude Code feature to be
  taught (see "Learning Claude Code" in docs/SPEC.md).

## 3. Reply briefly
- Give the full path of the file and one line on what tomorrow's feature is.
- Mention anything left hanging.
- Wish the user a good night. Keep it short: they're going to sleep.
