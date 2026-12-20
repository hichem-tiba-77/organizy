"""Set the login password of the REAL app in the repo-root .env, in one step.

Run it in your OWN terminal from the repo root (not through Claude Code's `!`
prompt: anything typed there lands in the transcript). Claude can't open .env.
    uv run --project backend python scripts/set_password.py
then restart the backend so it reads the new hash:
    docker compose up -d backend

It asks for the password twice (hidden). When stdin is not a terminal it reads
one line from stdin instead (never from the command line, which shell history
and the process list keep). It replaces the ADMIN_PASSWORD_HASH line (or adds
it), keeps a dated copy of the old file (.env.bak-<time>, gitignored), writes
atomically, keeps the file's line endings, and prints nothing secret. Same hash
and quoting as `python -m app.cli hash-password`.
"""

import getpass
import os
import shutil
import sys
from datetime import UTC, datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ENV = ROOT / ".env"
KEY = "ADMIN_PASSWORD_HASH"


def _key_of(line: str) -> str:
    """Variable name of a .env line ('' for comments and blank lines)."""
    stripped = line.strip()
    if stripped.startswith("#") or "=" not in stripped:
        return ""
    name = stripped.split("=", 1)[0].strip()
    if name.startswith("export "):
        name = name[len("export ") :].strip()
    return name


def update_env(text: str, hashed: str) -> tuple[str, bool]:
    """Return `text` with every KEY line set to the new hash, and whether one existed.

    Other lines, comments and the line-ending style are kept as they are.
    """
    newline = "\r\n" if "\r\n" in text else "\n"
    # Single quotes: docker compose then keeps the hash's $ signs as they are.
    new_line = f"{KEY}='{hashed}'"
    lines = text.splitlines()
    found = False
    for i, line in enumerate(lines):
        if _key_of(line) == KEY:
            lines[i] = new_line
            found = True
    if not found:
        lines.append(new_line)
    return newline.join(lines) + newline, found


def _read_password() -> str | None:
    if not sys.stdin.isatty():
        return sys.stdin.readline().rstrip("\r\n")
    password = getpass.getpass("New password: ")
    if password and getpass.getpass("Repeat password: ") != password:
        print("Passwords don't match.")
        return None
    return password


def main() -> int:
    if len(sys.argv) > 1:
        print("Don't pass the password as an argument (shell history keeps it).")
        print("Run the script with no argument: it asks for it, hidden.")
        return 1
    if not ENV.exists():
        print("No .env at the repo root: copy .env.example to .env first.")
        return 1
    password = _read_password()
    if password is None:
        return 1
    if not password:
        print("Password must not be empty.")
        return 1

    sys.path.insert(0, str(ROOT / "backend"))
    from app.core.security import hash_password

    # utf-8-sig drops a BOM (Notepad adds one) so the first key still matches.
    raw = ENV.read_bytes().decode("utf-8-sig")
    text, found = update_env(raw, hash_password(password))

    backup = ENV.with_name(f".env.bak-{datetime.now(UTC):%Y%m%dT%H%M%SZ}")
    shutil.copy2(ENV, backup)
    tmp = ENV.with_name(".env.tmp")
    tmp.write_bytes(text.encode("utf-8"))
    os.replace(tmp, ENV)  # atomic: .env is never left half-written

    print(
        f"{KEY} {'replaced' if found else 'added'} in .env (old file: {backup.name})."
    )
    print("Now run: docker compose up -d backend")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
