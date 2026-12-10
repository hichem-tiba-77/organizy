"""FastAPI dependencies shared by routers (overridable in tests)."""

from collections.abc import Iterator
from datetime import timedelta
from typing import Annotated

from fastapi import Depends, HTTPException, Request, Response, status
from sqlalchemy.orm import Session

from app.core.clock import Clock, get_clock
from app.core.config import Settings, get_settings
from app.core.db import get_sessionmaker
from app.core.storage import LocalStorage, Storage
from app.models import AuthSession
from app.services import auth as auth_service

SAFE_METHODS = frozenset({"GET", "HEAD", "OPTIONS"})


def get_db() -> Iterator[Session]:
    with get_sessionmaker()() as session:
        yield session


DbDep = Annotated[Session, Depends(get_db)]
SettingsDep = Annotated[Settings, Depends(get_settings)]
ClockDep = Annotated[Clock, Depends(get_clock)]


def get_storage(settings: SettingsDep) -> Storage:
    return LocalStorage(settings.uploads_dir)


StorageDep = Annotated[Storage, Depends(get_storage)]


def set_session_cookie(response: Response, settings: Settings, token: str) -> None:
    """httpOnly (no JS access), Secure (https only; Chrome treats localhost as
    secure), SameSite=Lax (not sent on cross-site POSTs). Max-Age matches the
    sliding server-side expiry.
    """
    response.set_cookie(
        key=settings.session_cookie_name,
        value=token,
        max_age=int(timedelta(days=settings.session_ttl_days).total_seconds()),
        path="/",
        httponly=True,
        secure=True,
        samesite="lax",
    )


def clear_session_cookie(response: Response, settings: Settings) -> None:
    response.delete_cookie(
        key=settings.session_cookie_name,
        path="/",
        httponly=True,
        secure=True,
        samesite="lax",
    )


def check_origin(request: Request, settings: SettingsDep) -> None:
    """CSRF guard on top of SameSite: browsers always send Origin on POST/PUT/
    PATCH/DELETE, so a foreign Origin is refused. No Origin means a non-browser
    client (curl, tests), which has no ambient cookies to abuse.
    """
    if request.method in SAFE_METHODS:
        return
    origin = request.headers.get("origin")
    if origin is not None and origin not in settings.allowed_origins:
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail="Origin not allowed")


def require_session(
    request: Request,
    response: Response,
    db: DbDep,
    settings: SettingsDep,
    clock: ClockDep,
) -> AuthSession:
    """Gate for every non-public route. Valid sessions slide (DB and cookie)."""
    token = request.cookies.get(settings.session_cookie_name)
    session = None
    if token:
        ttl = timedelta(days=settings.session_ttl_days)
        session = auth_service.touch_session(db, clock, token, ttl)
    if session is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, detail="Not authenticated")
    set_session_cookie(response, settings, token)
    return session


CurrentSession = Annotated[AuthSession, Depends(require_session)]
