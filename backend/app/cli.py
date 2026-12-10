"""Admin CLI: ``uv run python -m app.cli <command>``.

Commands:
  hash-password   prompt for the password and print the ADMIN_PASSWORD_HASH line
"""

import argparse
import getpass
import sys
from collections.abc import Sequence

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


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m app.cli")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("hash-password", help="hash the login password (argon2id)")
    args = parser.parse_args(argv)

    if args.command == "hash-password":
        return _hash_password()
    return 2  # pragma: no cover (argparse rejects unknown commands)


if __name__ == "__main__":
    raise SystemExit(main())
