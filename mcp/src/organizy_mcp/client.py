"""Small async HTTP client for the Organizy API (read-only use)."""

from __future__ import annotations

import logging
import time
from typing import Any

import anyio
import httpx

from organizy_mcp.config import Config

log = logging.getLogger("organizy_mcp")

COOKIE_NAME = "organizy_session"
_SANDBOX_CMD = "uv run --project backend python scripts/sandbox.py up"
LOGIN_RETRY_AFTER = 10.0  # seconds to reuse a login failure (5 logins/minute)


class OrganizyError(Exception):
    """An expected failure; the message is safe to show to the model."""


class OrganizyClient:
    def __init__(
        self,
        config: Config,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self._config = config
        # The session cookie is always Secure, so the jar would not send it over
        # plain http (sandbox). We keep the token ourselves and send it by hand.
        self._http = httpx.AsyncClient(
            base_url=config.url,
            transport=transport,
            timeout=15.0,
            headers={"Origin": config.origin, "Accept": "application/json"},
        )
        self._token: str | None = None
        # Parallel tool calls share one login (the API allows 5 logins/minute).
        self._login_lock = anyio.Lock()
        self._login_failure: tuple[float, OrganizyError] | None = None

    async def aclose(self) -> None:
        await self._http.aclose()

    async def _request(
        self,
        method: str,
        path: str,
        *,
        params: Any = None,
        json: Any = None,
        auth: bool = True,
    ) -> httpx.Response:
        headers = {}
        if auth and self._token:
            headers["Cookie"] = f"{COOKIE_NAME}={self._token}"
        try:
            self._http.cookies.clear()  # never let the jar double-send
            return await self._http.request(
                method, path, params=params, json=json, headers=headers
            )
        except (httpx.ConnectError, httpx.TimeoutException) as exc:
            raise OrganizyError(
                f"Cannot reach Organizy at {self._config.url}. "
                f"Start the sandbox: `{_SANDBOX_CMD}`"
            ) from exc
        except httpx.HTTPError as exc:
            raise OrganizyError(
                f"Network error talking to Organizy ({type(exc).__name__})."
            ) from exc

    async def _login(self) -> None:
        resp = await self._request(
            "POST",
            "/api/auth/login",
            json={"password": self._config.password},
            auth=False,
        )
        if resp.status_code == 401:
            raise OrganizyError(
                "Login refused: check ORGANIZY_PASSWORD / ORGANIZY_PASSWORD_FILE "
                "(the sandbox makes a new password on each `sandbox.py up`)."
            )
        if resp.status_code == 429:
            raise OrganizyError("Too many login attempts: wait a minute and retry.")
        if resp.status_code == 403:
            raise OrganizyError(
                f"Login refused: Origin {self._config.origin} is not allowed. Set "
                "ORGANIZY_ORIGIN to an origin in the backend's ALLOWED_ORIGINS "
                "(sandbox: http://localhost:3100)."
            )
        if resp.status_code >= 400:
            raise OrganizyError(f"Login failed (HTTP {resp.status_code}).")
        token = _token_from(resp)
        if not token:
            raise OrganizyError("Login worked but no session cookie was returned.")
        self._token = token
        log.info("logged in")

    async def _ensure_login(self, stale: str | None = None) -> None:
        async with self._login_lock:
            # Another call may have logged in while this one waited.
            if self._token is not None and self._token != stale:
                return
            self._token = None
            failed = self._login_failure
            if failed and time.monotonic() - failed[0] < LOGIN_RETRY_AFTER:
                raise failed[1]
            try:
                await self._login()
            except OrganizyError as exc:
                self._login_failure = (time.monotonic(), exc)
                raise
            self._login_failure = None

    async def get_json(self, path: str, params: Any = None) -> Any:
        if self._token is None:
            await self._ensure_login()
        used = self._token
        resp = await self._request("GET", path, params=params)
        if resp.status_code == 401:
            await self._ensure_login(stale=used)
            resp = await self._request("GET", path, params=params)
            if resp.status_code == 401:
                raise OrganizyError(
                    "Organizy keeps answering 'Not authenticated' after a new login."
                )
        return _check(resp)


def _token_from(resp: httpx.Response) -> str | None:
    for raw in resp.headers.get_list("set-cookie"):
        first = raw.split(";", 1)[0]
        name, _, value = first.partition("=")
        if name.strip() == COOKIE_NAME and value.strip():
            return value.strip()
    return None


def _check(resp: httpx.Response) -> Any:
    code = resp.status_code
    if code == 404:
        raise OrganizyError(
            "Not found: check the id (find ids with organizy_search or "
            "organizy_list_tasks)."
        )
    if code == 422:
        raise OrganizyError(f"Invalid request: {_detail(resp)}")
    if code == 429:
        raise OrganizyError("Organizy rate limit hit: wait a minute and retry.")
    if code >= 400:
        raise OrganizyError(f"Organizy answered HTTP {code}.")
    try:
        return resp.json()
    except ValueError:
        raise OrganizyError("Organizy returned a reply that is not JSON.") from None


def _detail(resp: httpx.Response) -> str:
    try:
        detail = resp.json().get("detail")
    except (ValueError, AttributeError):
        return "unprocessable input"
    if isinstance(detail, list):
        parts = []
        for item in detail[:3]:
            if isinstance(item, dict):
                loc = ".".join(str(p) for p in item.get("loc", []))
                parts.append(f"{loc}: {item.get('msg', '')}".strip(": "))
        return "; ".join(parts) or "unprocessable input"
    return str(detail)[:300]
