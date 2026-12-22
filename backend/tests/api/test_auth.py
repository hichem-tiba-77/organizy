"""Auth: login/logout/me, sliding sessions, rate limit, Origin check, route guard."""

import hashlib
import re
from datetime import datetime, timedelta

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import AuthSession
from tests.conftest import ALLOWED_ORIGIN, TEST_PASSWORD, FakeClock

COOKIE = "organizy_session"
THIRTY_DAYS = 30 * 24 * 3600


def _session_rows(db: Session) -> list[AuthSession]:
    db.expire_all()
    return list(db.scalars(select(AuthSession)))


def _set_cookie_header(response) -> str:
    return response.headers.get("set-cookie", "")


# --- Login -------------------------------------------------------------------


def test_login_sets_a_hardened_session_cookie(client: TestClient):
    response = client.post(
        "/api/auth/login",
        json={"password": TEST_PASSWORD},
        headers={"User-Agent": "pytest-phone"},
    )

    assert response.status_code == 200
    header = _set_cookie_header(response).lower()
    assert header.startswith(f"{COOKIE}=")
    assert "httponly" in header
    assert "secure" in header
    assert "samesite=lax" in header
    assert "path=/" in header
    assert f"max-age={THIRTY_DAYS}" in header


def test_login_stores_only_the_token_hash(
    client: TestClient, db_session: Session, clock: FakeClock
):
    response = client.post(
        "/api/auth/login",
        json={"password": TEST_PASSWORD},
        headers={"User-Agent": "pytest-phone"},
    )
    token = response.cookies[COOKIE]

    [row] = _session_rows(db_session)
    assert row.token_hash == hashlib.sha256(token.encode()).hexdigest()
    assert token not in row.token_hash
    assert row.expires_at == clock.now_utc() + timedelta(days=30)
    assert row.last_seen_at == clock.now_utc()
    assert row.user_agent == "pytest-phone"
    assert datetime.fromisoformat(response.json()["expires_at"]) == row.expires_at


def test_login_tokens_are_random(client: TestClient):
    first = client.post("/api/auth/login", json={"password": TEST_PASSWORD})
    second = client.post("/api/auth/login", json={"password": TEST_PASSWORD})
    assert first.cookies[COOKIE] != second.cookies[COOKIE]
    assert len(first.cookies[COOKIE]) >= 40


def test_wrong_password_is_401_without_details(client: TestClient, db_session):
    response = client.post("/api/auth/login", json={"password": "nope"})

    assert response.status_code == 401
    assert response.json() == {"detail": "Invalid credentials"}
    assert COOKIE not in _set_cookie_header(response)
    assert _session_rows(db_session) == []


def test_login_fails_when_no_password_hash_is_configured(client, settings):
    settings.admin_password_hash = None
    response = client.post("/api/auth/login", json={"password": TEST_PASSWORD})
    assert response.status_code == 401
    assert response.json() == {"detail": "Invalid credentials"}


def test_login_requires_a_password_field(client: TestClient):
    assert client.post("/api/auth/login", json={}).status_code == 422


# --- /me and logout ----------------------------------------------------------


def test_me_without_cookie_is_401(client: TestClient):
    response = client.get("/api/auth/me")
    assert response.status_code == 401
    assert response.json() == {"detail": "Not authenticated"}


def test_me_with_unknown_token_is_401(client: TestClient):
    response = client.get("/api/auth/me", headers={"Cookie": f"{COOKIE}=forged"})
    assert response.status_code == 401


def test_me_with_valid_session_is_200(logged_in: TestClient, clock: FakeClock):
    response = logged_in.get("/api/auth/me")
    assert response.status_code == 200
    expires_at = datetime.fromisoformat(response.json()["expires_at"])
    assert expires_at == clock.now_utc() + timedelta(days=30)


def test_logout_deletes_the_session_and_clears_the_cookie(
    logged_in: TestClient, db_session: Session
):
    response = logged_in.post("/api/auth/logout")

    assert response.status_code == 204
    header = _set_cookie_header(response).lower()
    assert header.startswith(f"{COOKIE}=")
    assert "max-age=0" in header
    assert _session_rows(db_session) == []
    assert logged_in.get("/api/auth/me").status_code == 401


def test_logout_requires_a_session(client: TestClient):
    assert client.post("/api/auth/logout").status_code == 401


# --- Sliding 30-day sessions -------------------------------------------------


def test_each_visit_slides_the_expiry(
    logged_in: TestClient, db_session: Session, clock: FakeClock
):
    login_time = clock.now_utc()
    clock.now_instant = login_time + timedelta(days=20)

    response = logged_in.get("/api/auth/me")

    assert response.status_code == 200
    [row] = _session_rows(db_session)
    assert row.last_seen_at == login_time + timedelta(days=20)
    assert row.expires_at == login_time + timedelta(days=50)
    # The cookie's lifetime slides too.
    assert f"max-age={THIRTY_DAYS}" in _set_cookie_header(response).lower()

    clock.now_instant = login_time + timedelta(days=45)
    assert logged_in.get("/api/auth/me").status_code == 200


def test_expired_session_is_rejected_and_removed(
    logged_in: TestClient, db_session: Session, clock: FakeClock
):
    clock.now_instant = clock.now_instant + timedelta(days=30, seconds=1)

    assert logged_in.get("/api/auth/me").status_code == 401
    assert _session_rows(db_session) == []


def test_session_is_still_valid_just_before_expiry(
    logged_in: TestClient, clock: FakeClock
):
    clock.now_instant = clock.now_instant + timedelta(days=30, seconds=-1)
    assert logged_in.get("/api/auth/me").status_code == 200


# --- Rate limit --------------------------------------------------------------


def test_sixth_login_attempt_in_a_minute_is_429(client: TestClient):
    for _ in range(5):
        assert client.post("/api/auth/login", json={"password": "x"}).status_code == 401

    response = client.post("/api/auth/login", json={"password": TEST_PASSWORD})

    assert response.status_code == 429
    assert COOKIE not in _set_cookie_header(response)


def test_rate_limit_does_not_apply_to_other_routes(logged_in: TestClient):
    for _ in range(10):
        assert logged_in.get("/api/auth/me").status_code == 200


# --- Origin check (CSRF) -----------------------------------------------------


def test_mutation_from_a_foreign_origin_is_403(client: TestClient, db_session):
    response = client.post(
        "/api/auth/login",
        json={"password": TEST_PASSWORD},
        headers={"Origin": "https://evil.example.com"},
    )
    assert response.status_code == 403
    assert response.json() == {"detail": "Origin not allowed"}
    assert _session_rows(db_session) == []


def test_mutation_from_the_allowed_origin_passes(client: TestClient):
    response = client.post(
        "/api/auth/login",
        json={"password": TEST_PASSWORD},
        headers={"Origin": ALLOWED_ORIGIN},
    )
    assert response.status_code == 200


def test_logout_from_a_foreign_origin_is_403(logged_in: TestClient, db_session):
    response = logged_in.post(
        "/api/auth/logout", headers={"Origin": "https://evil.example.com"}
    )
    assert response.status_code == 403
    assert len(_session_rows(db_session)) == 1


def test_safe_methods_ignore_the_origin(logged_in: TestClient):
    response = logged_in.get(
        "/api/auth/me", headers={"Origin": "https://evil.example.com"}
    )
    assert response.status_code == 200


# --- Every route is protected by default -------------------------------------

PUBLIC_OPERATIONS = {
    ("get", "/health"),
    ("get", "/ready"),
    ("post", "/api/auth/login"),
}
DUMMY_ID = "00000000-0000-0000-0000-000000000000"


def _operations(app) -> set[tuple[str, str]]:
    return {
        (method, path)
        for path, item in app.openapi()["paths"].items()
        for method in item
        if method in {"get", "post", "put", "patch", "delete"}
    }


def test_every_operation_requires_a_session_except_the_public_ones(client, app):
    """Black-box guard: call every documented operation with no cookie. Any route
    added later outside the protected router makes this fail.
    """
    operations = _operations(app)
    assert operations >= PUBLIC_OPERATIONS

    for method, path in sorted(operations - PUBLIC_OPERATIONS):
        url = re.sub(r"\{[^}]+\}", DUMMY_ID, path)
        response = client.request(method.upper(), url)
        assert response.status_code == 401, (method, path, response.status_code)


def test_public_operations_do_not_ask_for_a_session(client: TestClient):
    assert client.get("/health").status_code == 200
    # Validation error, not 401: login is reachable without a session.
    assert client.post("/api/auth/login", json={}).status_code == 422
