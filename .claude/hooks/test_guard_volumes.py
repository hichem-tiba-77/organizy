"""Tests for the volume guard hook.

Run: uv run --project backend pytest .claude/hooks -q
"""

import json
import subprocess
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).parent))
from guard_volumes import reason_to_block  # noqa: E402

BLOCKED = [
    "docker compose down -v",
    "docker compose down --volumes",
    "docker compose -p organizy down -v",
    "docker compose --project-name organizy down --volumes",
    "docker compose -f docker-compose.dev.yml down -v",
    "docker-compose down -v",
    "docker compose down -v --remove-orphans",
    "cd x && docker compose down -fv",
    "docker volume rm organizy_pgdata",
    "docker volume rm organizy-shots_pgdata organizy_uploads",
    "docker volume remove organizy-dev_pgdata",
    "docker volume prune -f",
    "docker volume prune --all",
    "docker system prune -a --volumes",
    "& docker compose down -v",
    "echo hi; docker compose down -v",
]

ALLOWED = [
    "docker compose down",
    "docker compose -p organizy-check down -v",
    "docker compose -p organizy-e2e down -v --remove-orphans",
    "docker compose --project-name=organizy-shots down --volumes",
    "docker volume rm organizy-shots_pgdata organizy-shots_uploads",
    "docker volume ls",
    "docker compose -f docker-compose.dev.yml up -d",
    "docker system prune -f",
    "git commit -m 'docker compose down -v is blocked'",
    "uv run pytest -q",
]


@pytest.mark.parametrize("command", BLOCKED)
def test_blocks(command: str) -> None:
    assert reason_to_block(command), command


@pytest.mark.parametrize("command", ALLOWED)
def test_allows(command: str) -> None:
    assert reason_to_block(command) is None, command


def test_hook_exit_codes() -> None:
    script = Path(__file__).with_name("guard_volumes.py")

    def run(cmd: str) -> int:
        payload = json.dumps({"tool_name": "Bash", "tool_input": {"command": cmd}})
        return subprocess.run(
            [sys.executable, script], input=payload, text=True, capture_output=True
        ).returncode

    assert run("docker compose down -v") == 2
    assert run("docker compose ps") == 0
