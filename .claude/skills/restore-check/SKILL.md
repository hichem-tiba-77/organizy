---
name: restore-check
description: Prove that Organizy's homelab backups can really be restored. Use when the user types /restore-check, asks "do my backups work?", or before a risky change on the homelab. Restores the newest backup into a throwaway Postgres on the homelab, compares the rows of every table, then removes it. Never touches the running app or its data.
---

# /restore-check: can the backup be restored?

1. Run it on the homelab (read-only for the app):
   `ssh <server> '~/organizy/app/homelab/restore-check.sh'`
   (`<server>`: the "Home server" line in `Documents\Claude\knowledge\machine.md`. Never write the address in this repo: it is public.) A specific backup: add its path, e.g. `~/organizy/backups/organizy-nightly-<date>.dump`.
2. Check that a recent copy is on this PC too: `pwsh -NoProfile -File scripts\pull-backups.ps1 -Server <server>`, then look at the newest file in
   `..\organizy-db-backups\homelab`.
3. Report one line: which backup, how many tables and rows, how old it is, and whether the PC has it.

- `restore ok` = every table has the same number of rows as when the backup was made.
- Rows differ, or `pg_restore` fails: say so plainly, show the diff (table names and counts only, never row contents) and
  run `~/organizy/app/homelab/backup.sh` for a fresh one.
- It also runs by itself on the 1st of each month (`organizy-restore-check.timer`).
- If the PC and the homelab are not reachable from each other, say it was not checked.
