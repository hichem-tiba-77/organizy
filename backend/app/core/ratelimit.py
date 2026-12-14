"""Rate limiting (slowapi). In-memory storage: fine for one backend process.

The login limit is keyed by device, not by IP (B2). In Docker every request
comes through the Next.js proxy, so the IP the backend sees is always the
frontend container, and the client's own X-Forwarded-For can't be trusted
(anyone could fake a new IP per attempt). A device that logged in before
carries a signed cookie (app.core.device) and gets its own bucket; everyone
else shares the "anonymous" one. So a stranger can burn the anonymous tries
but never lock the owner's phone out.
"""

from fastapi import Request
from slowapi import Limiter
from slowapi.util import get_remote_address

from app.core.config import Settings, get_settings
from app.core.device import DEVICE_COOKIE, device_id

limiter = Limiter(key_func=get_remote_address)


def _settings(request: Request) -> Settings:
    # The key function runs outside FastAPI's dependency injection, so honour
    # an override of get_settings (tests) by hand.
    provider = request.app.dependency_overrides.get(get_settings, get_settings)
    return provider()


def login_key(request: Request) -> str:
    device = device_id(request.cookies.get(DEVICE_COOKIE), _settings(request))
    return f"device:{device}" if device else "anonymous"
