"""B2 (review 2026-12-14): nobody can lock the owner out of the login.

Behind the Next.js proxy every request has the same IP, so a per-IP limit was
one shared bucket: anyone could burn its 5 tries a minute and keep the owner
out. A successful login now gives the device a signed cookie; logins from a
known device have their own bucket, everyone else shares the anonymous one.
Each bucket still allows only 5 tries a minute (a stolen cookie can't be used
to guess faster).
"""

from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.core.device import DEVICE_COOKIE
from tests.conftest import TEST_PASSWORD

LOGIN = "/api/auth/login"


@pytest.fixture
def stranger(app) -> Iterator[TestClient]:
    """Another browser: no cookies from the owner's device."""
    with TestClient(app, base_url="https://testserver") as other:
        yield other


def _burn(client: TestClient) -> None:
    """Wrong passwords until the bucket is empty (at most the 5 allowed)."""
    for _ in range(5):
        status = client.post(LOGIN, json={"password": "wrong"}).status_code
        assert status in (401, 429)
        if status == 429:
            return
    assert client.post(LOGIN, json={"password": "wrong"}).status_code == 429


def _device_cookie_header(response) -> str:
    return next(
        h
        for h in response.headers.get_list("set-cookie")
        if h.startswith(f"{DEVICE_COOKIE}=")
    )


def test_a_successful_login_marks_the_device(client: TestClient):
    response = client.post(LOGIN, json={"password": TEST_PASSWORD})

    assert response.status_code == 200
    header = _device_cookie_header(response).lower()
    assert "httponly" in header
    assert "secure" in header
    assert "samesite=lax" in header
    assert "path=/api/auth" in header
    assert "max-age=31536000" in header


def test_a_stranger_burning_the_limit_does_not_lock_out_a_known_device(
    client: TestClient, stranger: TestClient
):
    assert client.post(LOGIN, json={"password": TEST_PASSWORD}).status_code == 200

    _burn(stranger)
    assert stranger.post(LOGIN, json={"password": TEST_PASSWORD}).status_code == 429

    assert client.post(LOGIN, json={"password": TEST_PASSWORD}).status_code == 200


def test_a_known_device_has_its_own_limit_too(client: TestClient):
    assert client.post(LOGIN, json={"password": TEST_PASSWORD}).status_code == 200

    _burn(client)

    assert client.post(LOGIN, json={"password": TEST_PASSWORD}).status_code == 429


def test_a_forged_device_cookie_counts_as_anonymous(
    client: TestClient, stranger: TestClient
):
    _burn(stranger)
    client.cookies.set(DEVICE_COOKIE, "made-up.0000", domain="testserver")

    assert client.post(LOGIN, json={"password": TEST_PASSWORD}).status_code == 429


def test_a_new_password_invalidates_old_device_cookies(
    client: TestClient, stranger: TestClient, settings: Settings
):
    assert client.post(LOGIN, json={"password": TEST_PASSWORD}).status_code == 200
    # The owner sets a new password: the signing key changes with it.
    settings.admin_password_hash = settings.admin_password_hash + "x"

    _burn(stranger)

    assert client.post(LOGIN, json={"password": TEST_PASSWORD}).status_code == 429


@pytest.mark.parametrize("cookie", ["a.é", "é.abc", "no-dot", ".", "x."])
def test_a_malformed_device_cookie_is_anonymous_not_an_error(
    client: TestClient, cookie: str
):
    client.cookies.set(DEVICE_COOKIE, cookie, domain="testserver")

    response = client.post(LOGIN, json={"password": "wrong"})

    assert response.status_code == 401
