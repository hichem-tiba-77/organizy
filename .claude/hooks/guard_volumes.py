"""Claude Code PreToolUse hook: never wipe Organizy's real Docker volumes.

The real data lives in the volumes of the compose projects "organizy" (full
stack: organizy_pgdata, organizy_uploads) and "organizy-dev" (dev DB:
organizy-dev_pgdata). The deny rules in settings.json only match exact
spellings ("docker compose down -v *"), so this hook reads the whole command
and blocks every way of deleting those volumes:

- docker compose ... down -v / --volumes   unless -p names a throwaway project
- docker volume rm <name>                   unless every name is throwaway
- docker volume prune                       always (it deletes stopped stacks' data)
- docker system prune --volumes             always

Throwaway projects (fake data only): organizy-check, organizy-e2e, organizy-shots.

Claude Code pipes {"tool_name": "Bash", "tool_input": {"command": "..."}} on stdin.
Exit 2 + a reason on stderr blocks the call; Claude sees the reason.
"""

import json
import re
import shlex
import sys

THROWAWAY = ("organizy-check", "organizy-e2e", "organizy-shots")


def _split_commands(command: str) -> list[list[str]]:
    """Split a shell line on ; && || | and newlines, then into words."""
    parts = re.split(r"\|\||&&|[;|\n]", command)
    words = []
    for part in parts:
        try:
            tokens = shlex.split(part, posix=True)
        except ValueError:
            tokens = part.split()
        # PowerShell call operator / env prefixes are noise here.
        tokens = [t for t in tokens if t not in ("&", "sudo")]
        if tokens:
            words.append(tokens)
    return words


def _is_throwaway(name: str) -> bool:
    return any(name == p or name.startswith(f"{p}_") for p in THROWAWAY)


def _project(tokens: list[str]) -> str | None:
    for i, tok in enumerate(tokens):
        if tok in ("-p", "--project-name") and i + 1 < len(tokens):
            return tokens[i + 1]
        if tok.startswith("--project-name="):
            return tok.split("=", 1)[1]
        if tok.startswith("-p") and len(tok) > 2 and not tok.startswith("--"):
            return tok[2:]
    return None


def _has_volumes_flag(tokens: list[str]) -> bool:
    for tok in tokens:
        if tok in ("-v", "--volumes") or tok.startswith("--volumes="):
            return True
        # Combined short flags such as -vt or -fv.
        if re.fullmatch(r"-[a-zA-Z]*v[a-zA-Z]*", tok):
            return True
    return False


def reason_to_block(command: str) -> str | None:
    for tokens in _split_commands(command):
        lowered = [t.lower() for t in tokens]
        if "docker" not in lowered and "docker-compose" not in lowered:
            continue
        start = (
            lowered.index("docker")
            if "docker" in lowered
            else lowered.index("docker-compose")
        )
        args = lowered[start + 1 :]
        is_compose = lowered[start] == "docker-compose" or (args[:1] == ["compose"])

        if is_compose and "down" in args and _has_volumes_flag(args):
            project = _project(args)
            if project is None or not _is_throwaway(project):
                return (
                    "Blocked: `compose down` with volumes would delete the data of "
                    f"project {project or 'organizy/organizy-dev'} (real data). "
                    "Only throwaway projects (-p organizy-check, organizy-e2e, "
                    "organizy-shots) may be removed with -v."
                )
        if args[:2] == ["volume", "prune"]:
            return (
                "Blocked: `docker volume prune` deletes the volumes of every stopped "
                "stack, including organizy_pgdata (real data). Remove named "
                "throwaway volumes instead."
            )
        if args[:2] in (["volume", "rm"], ["volume", "remove"]):
            names = [t for t in tokens[start + 3 :] if not t.startswith("-")]
            unsafe = [n for n in names if not _is_throwaway(n)]
            if unsafe or not names:
                return f"Blocked: `docker volume rm` on non-throwaway volumes: {unsafe}"
        if args[:2] == ["system", "prune"] and _has_volumes_flag(args):
            return "Blocked: `docker system prune --volumes` can delete real data."
    return None


def main() -> int:
    try:
        payload = json.load(sys.stdin)
    except json.JSONDecodeError:
        return 0
    command = (payload.get("tool_input") or {}).get("command") or ""
    reason = reason_to_block(command)
    if reason:
        print(reason, file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
