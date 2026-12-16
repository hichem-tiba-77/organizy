"""Build and start a THROWAWAY copy of the Docker stack, test it, then remove it.

Run from the repo root:
    uv run --project backend python .claude/skills/phase-check/scripts/stack_check.py [--keep]

Safety: it only ever uses the compose project "organizy-check" (its own
containers, network and volumes) and a random login password made here. It
never touches organizy_* (Docker stack) or organizy-dev_* (dev DB) volumes.
--keep leaves the stack running (http://localhost:3300) for a manual look;
remove it later with: docker compose -p organizy-check down -v
"""

import io
import json
import os
import secrets
import subprocess
import sys
import time
from datetime import UTC, datetime
from pathlib import Path

import httpx
from PIL import Image

PROJECT = "organizy-check"  # never "organizy" or "organizy-dev": down -v wipes volumes
PORT = "3300"
BASE = f"http://localhost:{PORT}"
ROOT = Path(__file__).resolve().parents[4]

sys.path.insert(0, str(ROOT / "backend"))
from app.core.security import hash_password  # noqa: E402

results: list[tuple[str, bool, str]] = []


def check(name: str, ok: bool, detail: str = "") -> bool:
    results.append((name, ok, detail))
    return ok


def compose(
    *args: str, env: dict[str, str] | None = None
) -> subprocess.CompletedProcess:
    return subprocess.run(
        ["docker", "compose", "-p", PROJECT, *args],
        cwd=ROOT,
        env=env,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )


def safe_down(*extra: str) -> None:
    """`down -v` deletes volumes, so first prove every volume belongs to the
    throwaway project. A fixed `name:` on a volume in docker-compose.yml (e.g.
    organizy_pgdata) would otherwise make this delete real data."""
    cfg = compose("config", "--format", "json")
    if cfg.returncode != 0:
        raise SystemExit(f"Refusing down -v: compose config failed:\n{cfg.stderr}")
    names = [
        v.get("name", "") for v in json.loads(cfg.stdout).get("volumes", {}).values()
    ]
    unsafe = [n for n in names if not n.startswith(f"{PROJECT}_")]
    if unsafe:
        raise SystemExit(f"Refusing down -v: volumes outside {PROJECT}: {unsafe}")
    compose("down", "-v", "--remove-orphans", *extra)


def smoke(password: str) -> None:
    c = httpx.Client(base_url=BASE, timeout=15, follow_redirects=False)

    deadline = time.monotonic() + 60
    while True:  # poll /health through the frontend proxy
        try:
            r = c.get("/health")
            if r.status_code == 200:
                break
        except httpx.HTTPError:
            pass
        if time.monotonic() > deadline:
            check("GET /health (via frontend)", False, "no 200 within 60 s")
            return
        time.sleep(2)
    check("GET /health (via frontend)", r.json().get("database") == "ok", r.text)

    r = c.get("/")
    check(
        "/ redirects to /login",
        "/login" in r.headers.get("location", ""),
        str(r.status_code),
    )
    r = c.get("/login")
    check("/login page renders", r.status_code == 200, str(r.status_code))
    r = c.get("/api/spaces")
    check("API without session -> 401", r.status_code == 401, str(r.status_code))
    r = c.post(
        "/api/auth/login",
        json={"password": password},
        headers={"Origin": "http://evil.example.com"},
    )
    check("Foreign Origin -> 403 (CSRF)", r.status_code == 403, str(r.status_code))

    r = c.post("/api/auth/login", json={"password": password}, headers={"Origin": BASE})
    set_cookie = r.headers.get("set-cookie", "")
    if not check(
        "Login -> 200, httpOnly Secure cookie",
        r.status_code == 200
        and "httponly" in set_cookie.lower()
        and "secure" in set_cookie.lower(),
        str(r.status_code),
    ):
        return
    auth = {"Cookie": set_cookie.split(";", 1)[0], "Origin": BASE}

    r = c.get("/api/spaces", headers=auth)
    check(
        "Seeded spaces (migrate + seed base)",
        r.status_code == 200 and len(r.json()) >= 4,
        r.text[:120],
    )
    r = c.get("/", headers=auth)
    check("Home renders when logged in", r.status_code == 200, str(r.status_code))

    r = c.post(
        "/api/people", json={"full_name": "Check Person"}, headers=auth
    )  # fake person
    person_id = r.json().get("id") if r.status_code in (200, 201) else None
    if check("Create a fake person", person_id is not None, r.text[:120]):
        buf = io.BytesIO()
        Image.new("RGB", (600, 400), (40, 120, 200)).save(buf, "PNG")
        r = c.put(
            f"/api/people/{person_id}/photo",
            files={"file": ("p.png", buf.getvalue(), "image/png")},
            headers=auth,
        )
        check(
            "Photo upload (uploads volume writable)", r.status_code == 200, r.text[:120]
        )
        r = c.get(f"/api/people/{person_id}/photo", headers=auth)
        check(
            "Photo read back as JPEG",
            r.status_code == 200 and r.content[:3] == b"\xff\xd8\xff",
            str(r.status_code),
        )

    # Last: the limit is one shared bucket behind the proxy (see app/core/ratelimit.py).
    codes = [
        c.post(
            "/api/auth/login", json={"password": "wrong"}, headers={"Origin": BASE}
        ).status_code
        for _ in range(6)
    ]
    check("Login rate limit -> 429", 429 in codes, str(codes))


def main() -> int:
    keep = "--keep" in sys.argv
    password = secrets.token_urlsafe(16)  # never printed
    env = {
        **os.environ,
        "ADMIN_PASSWORD_HASH": hash_password(password),
        "APP_PORT": PORT,
        "ALLOWED_ORIGINS": BASE,
        "SEED_DEMO": "false",
        # Rerun the images' OS security upgrade once a day (Dockerfile ARG).
        "SECURITY_REFRESH": datetime.now(UTC).strftime("%Y-%m-%d"),
    }

    safe_down()  # leftovers from an earlier, interrupted run
    t0 = time.monotonic()
    up = compose("up", "-d", "--build", "--wait", "--wait-timeout", "300", env=env)
    tail = "\n".join((up.stdout + up.stderr).strip().splitlines()[-15:])
    built = check(
        f"docker compose up --build --wait ({time.monotonic() - t0:.0f} s)",
        up.returncode == 0,
        tail,
    )

    if built:
        ps = compose("ps", "-a", "--format", "{{.Service}} {{.Status}}")
        status = dict(line.split(" ", 1) for line in ps.stdout.strip().splitlines())
        # Right after `up --wait` Docker can still report migrate as "Up" for a
        # moment (seen once). Read its state and exit code, retrying up to 15 s.
        state = ""
        for _ in range(15):
            state = compose(
                "ps", "-a", "migrate", "--format", "{{.State}} {{.ExitCode}}"
            ).stdout.strip()
            if state.startswith("exited"):
                break
            time.sleep(1)
        check("migrate exited 0", state == "exited 0", state or "?")
        for svc in ("db", "backend", "frontend"):
            check(
                f"{svc} healthy",
                "(healthy)" in status.get(svc, ""),
                status.get(svc, "?"),
            )
        for svc in ("backend", "frontend"):
            uid = compose("exec", "-T", svc, "id", "-u").stdout.strip()
            check(f"{svc} runs as non-root", uid.isdigit() and uid != "0", f"uid={uid}")
        smoke(password)
    else:
        print(compose("logs", "--tail", "30").stdout)

    sizes = subprocess.run(
        # The table shows CONTENT SIZE (compressed, what a registry stores).
        ["docker", "image", "ls", "--filter", f"reference={PROJECT}-*"],
        capture_output=True,
        text=True,
    ).stdout.strip()

    if keep and built:
        print(
            f"Stack kept running at {BASE}. Remove it with: docker compose -p {PROJECT} down -v"
        )
    else:
        safe_down()
        # Drop the test images by name (--rmi all would also remove the
        # postgres image the dev stack uses; --rmi local skips named images).
        subprocess.run(
            ["docker", "image", "rm", f"{PROJECT}-backend", f"{PROJECT}-frontend"],
            capture_output=True,
        )

    width = max(len(n) for n, _, _ in results)
    print("\nRESULT  CHECK")
    for name, ok, detail in results:
        print(
            f"{'PASS' if ok else 'FAIL'}    {name.ljust(width)}  {'' if ok else detail}"
        )
    print(f"\nImages:\n{sizes}")
    return 0 if all(ok for _, ok, _ in results) else 1


if __name__ == "__main__":
    raise SystemExit(main())
