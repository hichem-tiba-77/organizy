"""Known-device cookie for the login rate limit (B2).

Behind the Next.js proxy every request comes from the same address, and the
client's X-Forwarded-For can't be trusted, so an IP-based limit is one shared
bucket that anyone can burn to lock the owner out. Instead, a successful login
gives the device a signed cookie "<id>.<signature>". Login attempts that carry
a valid one are limited per device; all others share the anonymous bucket.

The signing key is the admin password hash (a server-side value from the env):
no database change, and setting a new password invalidates every old cookie.
"""

import hashlib
import hmac
import secrets

from fastapi import Request, Response

from app.core.config import Settings

DEVICE_COOKIE = "organizy_device"
DEVICE_MAX_AGE = 365 * 24 * 60 * 60  # one year
_PATH = "/api/auth"  # only the login (and logout) routes ever see it


def _signature(device_id: str, key: str) -> str:
    return hmac.new(key.encode(), device_id.encode(), hashlib.sha256).hexdigest()


def device_id(cookie: str | None, settings: Settings) -> str | None:
    """The device id when the cookie is genuine, else None."""
    key = settings.admin_password_hash
    if not cookie or not key or "." not in cookie:
        return None
    device, signature = cookie.rsplit(".", 1)
    # Bytes: compare_digest raises TypeError on non-ASCII str (a forged cookie
    # must be refused, not crash the login with a 500).
    expected = _signature(device, key).encode()
    if not device or not hmac.compare_digest(signature.encode(), expected):
        return None
    return device


def remember_device(request: Request, response: Response, settings: Settings) -> None:
    """After a successful login: keep a genuine cookie, else issue a new one."""
    key = settings.admin_password_hash
    if not key or device_id(request.cookies.get(DEVICE_COOKIE), settings):
        return
    device = secrets.token_urlsafe(16)
    response.set_cookie(
        DEVICE_COOKIE,
        f"{device}.{_signature(device, key)}",
        max_age=DEVICE_MAX_AGE,
        path=_PATH,
        httponly=True,
        secure=True,
        samesite="lax",
    )
