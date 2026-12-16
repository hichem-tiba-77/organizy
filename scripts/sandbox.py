"""The SANDBOX: a throwaway copy of Organizy with fake data, for e2e tests,
user-tester agents and manual experiments. Never the real data.

Run from the repo root:
    uv run --project backend python scripts/sandbox.py up        build + start (keeps data)
    uv run --project backend python scripts/sandbox.py reset     wipe + start fresh
    uv run --project backend python scripts/sandbox.py status    is it up? URL + password file
    uv run --project backend python scripts/sandbox.py stop      stop containers, keep data
    uv run --project backend python scripts/sandbox.py destroy   remove containers AND volumes

What it is: the normal docker-compose.yml stack under its own compose project
"organizy-e2e" (own containers, network, volumes organizy-e2e_*), database
organizy_e2e, app on http://localhost:3100. It never touches the projects
"organizy" (real data) or "organizy-dev" (dev DB).

Login: a random password is made on each `up`/`reset` and written to
.sandbox/password (gitignored). Playwright and the user-tester agent read it
from there (or from E2E_PASSWORD). Demo data: seed base + the 3 fake people.
"""

import json
import os
import secrets
import subprocess
import sys
import time
import urllib.error
import urllib.request
from datetime import UTC, datetime
from pathlib import Path

PROJECT = "organizy-e2e"  # never "organizy" or "organizy-dev": destroy wipes volumes
PORT = os.environ.get("SANDBOX_PORT", "3100")
BASE = f"http://localhost:{PORT}"
ROOT = Path(__file__).resolve().parents[1]
STATE = ROOT / ".sandbox"
PASSWORD_FILE = STATE / "password"

sys.path.insert(0, str(ROOT / "backend"))
from app.core.security import hash_password  # noqa: E402


def compose(*args: str, env: dict[str, str] | None = None, quiet: bool = True):
    return subprocess.run(
        ["docker", "compose", "-p", PROJECT, *args],
        cwd=ROOT,
        env=env,
        capture_output=quiet,
        text=True,
        encoding="utf-8",
        errors="replace",
    )


def assert_throwaway_volumes() -> None:
    """Prove every volume of this project is organizy-e2e_* before deleting.
    A fixed `name:` on a volume in docker-compose.yml would otherwise make
    `down -v` delete real data."""
    cfg = compose("config", "--format", "json")
    if cfg.returncode != 0:
        raise SystemExit(f"Refusing: compose config failed:\n{cfg.stderr}")
    names = [
        v.get("name", "") for v in json.loads(cfg.stdout).get("volumes", {}).values()
    ]
    unsafe = [n for n in names if not n.startswith(f"{PROJECT}_")]
    if unsafe:
        raise SystemExit(f"Refusing: volumes outside {PROJECT}: {unsafe}")


def stack_env(password: str) -> dict[str, str]:
    return {
        **os.environ,
        # Shell values win over the repo-root .env that compose also reads.
        "POSTGRES_DB": "organizy_e2e",
        "ADMIN_PASSWORD_HASH": hash_password(password),
        "APP_PORT": PORT,
        "ALLOWED_ORIGINS": BASE,
        "SEED_DEMO": "true",
        # Rerun the images' OS security upgrade once a day (Dockerfile ARG).
        "SECURITY_REFRESH": datetime.now(UTC).strftime("%Y-%m-%d"),
    }


def wait_healthy(timeout: float = 90) -> bool:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        try:
            with urllib.request.urlopen(f"{BASE}/health", timeout=5) as r:
                if r.status == 200 and json.load(r).get("database") == "ok":
                    return True
        except (urllib.error.URLError, OSError, ValueError):
            pass
        time.sleep(2)
    return False


def write_password(password: str) -> None:
    STATE.mkdir(exist_ok=True)
    (STATE / ".gitignore").write_text("*\n", encoding="utf-8")
    # 0o600: only this user can read it (matters on Linux/macOS).
    fd = os.open(PASSWORD_FILE, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as handle:
        handle.write(password)


def up(fresh: bool) -> int:
    if fresh:
        assert_throwaway_volumes()
        compose("down", "-v", "--remove-orphans")
    # The old password stops working as soon as the new hash is applied.
    PASSWORD_FILE.unlink(missing_ok=True)
    password = secrets.token_urlsafe(16)
    env = stack_env(password)
    t0 = time.monotonic()
    print(f"Building and starting {PROJECT} (first build takes a few minutes)...")
    result = compose(
        "up", "-d", "--build", "--wait", "--wait-timeout", "300", env=env, quiet=False
    )
    if result.returncode != 0:
        print(compose("logs", "--tail", "40").stdout)
        return 1
    write_password(password)
    # The migrate job ran `seed base`; add the 3 fake people (no-op if present).
    seed = compose(
        "run",
        "--rm",
        "--no-deps",
        "migrate",
        "python",
        "-m",
        "app.cli",
        "seed",
        "demo",
        env=env,
    )
    print(seed.stdout.strip() or seed.stderr.strip())
    if seed.returncode != 0:
        print("seed demo failed.")
        return 1
    if not wait_healthy():
        print(f"{BASE}/health did not answer 200.")
        return 1
    print(f"Sandbox up in {time.monotonic() - t0:.0f} s at {BASE}")
    print(f"Login password: in {PASSWORD_FILE} (new one on every up/reset)")
    return 0


def status() -> int:
    ps = compose("ps", "-a", "--format", "{{.Service}}\t{{.Status}}")
    print(ps.stdout.strip() or "Sandbox is not running.")
    healthy = wait_healthy(timeout=3)
    print(f"{BASE}/health: {'ok' if healthy else 'not reachable'}")
    print(
        f"Password file: {PASSWORD_FILE} ({'present' if PASSWORD_FILE.exists() else 'missing'})"
    )
    return 0 if healthy else 1


def main() -> int:
    action = sys.argv[1] if len(sys.argv) > 1 else "status"
    if action == "up":
        return up(fresh=False)
    if action == "reset":
        return up(fresh=True)
    if action == "status":
        return status()
    if action == "stop":
        return compose("stop", quiet=False).returncode
    if action == "destroy":
        assert_throwaway_volumes()
        compose("down", "-v", "--remove-orphans", quiet=False)
        subprocess.run(
            ["docker", "image", "rm", f"{PROJECT}-backend", f"{PROJECT}-frontend"],
            capture_output=True,
        )
        PASSWORD_FILE.unlink(missing_ok=True)
        print("Sandbox removed (containers, volumes, images).")
        return 0
    print(__doc__)
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
