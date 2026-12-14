"""Single-user password login with server-side sessions."""

from datetime import datetime, timedelta

from fastapi import APIRouter, HTTPException, Request, Response, status
from pydantic import BaseModel, Field

from app.api.deps import (
    ClockDep,
    CurrentSession,
    DbDep,
    SettingsDep,
    clear_session_cookie,
    set_session_cookie,
)
from app.core.device import remember_device
from app.core.ratelimit import limiter, login_key
from app.core.security import verify_password
from app.services import auth as auth_service

# Public: login only. Everything else lives on the protected router.
public_router = APIRouter(prefix="/auth", tags=["auth"])
router = APIRouter(prefix="/auth", tags=["auth"])


class LoginIn(BaseModel):
    password: str = Field(min_length=1, max_length=1024)


class SessionOut(BaseModel):
    expires_at: datetime


@public_router.post(
    "/login",
    response_model=SessionOut,
    responses={401: {"description": "Invalid credentials"}, 429: {}},
)
@limiter.limit("5/minute", key_func=login_key)
def login(
    request: Request,
    response: Response,
    body: LoginIn,
    db: DbDep,
    settings: SettingsDep,
    clock: ClockDep,
) -> SessionOut:
    # Same answer for a wrong password and a missing hash: no detail leaks.
    if not verify_password(body.password, settings.admin_password_hash):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, detail="Invalid credentials")
    token, session = auth_service.create_session(
        db,
        clock,
        ttl=timedelta(days=settings.session_ttl_days),
        user_agent=request.headers.get("user-agent"),
    )
    set_session_cookie(response, settings, token)
    remember_device(request, response, settings)
    return SessionOut(expires_at=session.expires_at)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(
    request: Request,
    response: Response,
    _session: CurrentSession,
    db: DbDep,
    settings: SettingsDep,
) -> None:
    auth_service.delete_session(db, request.cookies[settings.session_cookie_name])
    clear_session_cookie(response, settings)


@router.get("/me", response_model=SessionOut)
def me(session: CurrentSession) -> SessionOut:
    return SessionOut(expires_at=session.expires_at)
