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
# Flags of a shell that take a whole command line as their value.
WRAPPER_FLAGS = ("-c", "/c", "-command", "/command")


def _split_commands(command: str) -> list[list[str]]:
    """Join line continuations, then split into commands on ; & && || | and
    newlines OUTSIDE quotes, so a quoted commit message or PR body that mentions
    a dangerous command is never read as one."""
    command = re.sub(r"[\\`]\r?\n", " ", command)
    try:
        lex = shlex.shlex(command, posix=True, punctuation_chars=";&|\n")
        lex.whitespace = " \t\r"
        lex.whitespace_split = True
        commands: list[list[str]] = [[]]
        for token in lex:
            if token and set(token) <= set(";&|\n"):
                commands.append([])
            elif token != "sudo":
                commands[-1].append(token)
        return [c for c in commands if c]
    except ValueError:  # unbalanced quotes: fall back to a naive split (stricter)
        return _naive_split(command)


def _naive_split(command: str) -> list[list[str]]:
    words = []
    for part in re.split(r"\|\||&&|[;|&\n]", command):
        try:
            tokens = shlex.split(part, posix=True)
        except ValueError:
            tokens = part.split()
        tokens = [t for t in tokens if t != "sudo"]
        if tokens:
            words.append(tokens)
    return words


def _is_docker(token: str) -> str | None:
    """'docker' or 'docker-compose' for any spelling: docker.exe, a full path."""
    name = token.lower().removesuffix(".exe")
    if name.endswith("docker-compose"):
        return "docker-compose"
    if name.endswith("docker"):
        return "docker"
    return None


def _is_throwaway(name: str) -> bool:
    return any(name == p or name.startswith(f"{p}_") for p in THROWAWAY)


def _project(tokens: list[str]) -> str | None:
    """The compose project name; like Docker, the LAST -p wins."""
    project = None
    for i, tok in enumerate(tokens):
        if tok in ("-p", "--project-name") and i + 1 < len(tokens):
            project = tokens[i + 1]
        elif tok.startswith("--project-name="):
            project = tok.split("=", 1)[1]
        elif tok.startswith("-p") and len(tok) > 2 and not tok.startswith("--"):
            project = tok[2:]
    return project


def _has_volumes_flag(tokens: list[str]) -> bool:
    for tok in tokens:
        if tok in ("-v", "--volumes") or tok.startswith("--volumes="):
            return True
        # Combined short flags such as -vt or -fv.
        if re.fullmatch(r"-[a-zA-Z]*v[a-zA-Z]*", tok):
            return True
    return False


def _subcommand(args: list[str]) -> list[str]:
    """Drop docker's global flags (--context x, --log-level x, -H x...) so
    `docker --context default volume rm ...` is read as `volume rm ...`."""
    for i, tok in enumerate(args):
        if tok in ("compose", "volume", "system"):
            return args[i:]
    return []


def _check_docker(kind: str, tokens: list[str]) -> str | None:
    args = [t.lower() for t in tokens]
    sub = args if kind == "docker-compose" else _subcommand(args)
    is_compose = kind == "docker-compose" or sub[:1] == ["compose"]

    if is_compose and "down" in sub and _has_volumes_flag(sub):
        project = _project(sub)
        if project is None or not _is_throwaway(project):
            return (
                "Blocked: `compose down` with volumes would delete the data of "
                f"project {project or 'organizy/organizy-dev'} (real data). "
                "Only throwaway projects (-p organizy-check, organizy-e2e, "
                "organizy-shots) may be removed with -v."
            )
    if sub[:2] == ["volume", "prune"]:
        return (
            "Blocked: `docker volume prune` deletes the volumes of every stopped "
            "stack, including organizy_pgdata (real data). Remove named "
            "throwaway volumes instead."
        )
    if sub[:2] in (["volume", "rm"], ["volume", "remove"]):
        names = [t for t in sub[2:] if not t.startswith("-")]
        unsafe = [n for n in names if not _is_throwaway(n)]
        if unsafe or not names:
            return f"Blocked: `docker volume rm` on non-throwaway volumes: {unsafe}"
    if sub[:2] == ["system", "prune"] and _has_volumes_flag(sub):
        return "Blocked: `docker system prune --volumes` can delete real data."
    return None


def reason_to_block(command: str, depth: int = 0) -> str | None:
    for tokens in _split_commands(command):
        lowered = [t.lower() for t in tokens]
        # wsl --unregister docker-desktop(-data) deletes every Docker volume.
        if "--unregister" in lowered and any(
            t.startswith("docker-desktop") for t in lowered
        ):
            return (
                "Blocked: unregistering Docker Desktop's WSL distro wipes all volumes."
            )
        # bash -c '...', powershell -Command "...", cmd /c ...: check the inner line.
        if depth < 3:
            for i, tok in enumerate(lowered[:-1]):
                if tok in WRAPPER_FLAGS:
                    inner = reason_to_block(" ".join(tokens[i + 1 :]), depth + 1)
                    if inner:
                        return inner
        for i, tok in enumerate(tokens):
            kind = _is_docker(tok)
            if kind:
                reason = _check_docker(kind, tokens[i + 1 :])
                if reason:
                    return reason
                break
    return None


def main() -> int:
    try:
        payload = json.load(sys.stdin)
    except json.JSONDecodeError:
        return 0
    command = (payload.get("tool_input") or {}).get("command") or ""
    try:
        reason = reason_to_block(command)
    except Exception as exc:  # fail closed: a crash must not let a command through
        reason = (
            f"Blocked: the volume guard crashed ({exc!r}); check the command by hand."
        )
    if reason:
        print(reason, file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
