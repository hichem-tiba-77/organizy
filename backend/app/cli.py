"""Admin CLI: ``uv run python -m app.cli <command>``.

Commands:
  hash-password   prompt for the password and print the ADMIN_PASSWORD_HASH line
  seed base       first-run spaces, departments and tasks (only on an empty DB)
  seed demo       3 fake people for development (only when SEED_DEMO=true and
                  the People book is empty)
"""

import argparse
import getpass
import sys
from collections.abc import Sequence

from app.core.clock import get_clock
from app.core.config import get_settings
from app.core.db import get_sessionmaker
from app.core.security import hash_password


def _hash_password() -> int:
    password = getpass.getpass("New password: ")
    if not password:
        print("Password must not be empty.", file=sys.stderr)
        return 1
    if getpass.getpass("Repeat password: ") != password:
        print("Passwords don't match.", file=sys.stderr)
        return 1
    # Single quotes: neither docker compose nor python-dotenv expands the "$"
    # signs inside a single-quoted .env value.
    print("Paste this line into .env:")
    print(f"ADMIN_PASSWORD_HASH='{hash_password(password)}'")
    return 0


def _seed(what: str) -> int:
    from app.services import seed

    if what == "demo" and not get_settings().seed_demo:
        print("Demo people skipped: SEED_DEMO is not true (never set it in prod).")
        return 0

    db = get_sessionmaker()()
    try:
        run = seed.seed_base if what == "base" else seed.seed_demo
        done = run(db, get_clock())
    finally:
        db.close()

    if done:
        print(f"Seeded {what} data.")
    else:
        print(f"Seed {what} skipped: the database already has data.")
    return 0


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m app.cli")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("hash-password", help="hash the login password (argon2id)")
    seed_parser = commands.add_parser("seed", help="add first-run data (runs once)")
    seed_parser.add_argument("what", choices=["base", "demo"])
    args = parser.parse_args(argv)

    if args.command == "hash-password":
        return _hash_password()
    if args.command == "seed":
        return _seed(args.what)
    return 2  # pragma: no cover (argparse rejects unknown commands)


if __name__ == "__main__":
    raise SystemExit(main())
