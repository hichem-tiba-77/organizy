"""FastAPI application factory."""

import logging

from fastapi import APIRouter, Depends, FastAPI, Request
from fastapi.responses import JSONResponse
from psycopg import errors as pg_errors
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from sqlalchemy.exc import IntegrityError

from app.api.deps import check_origin, require_session
from app.api.routes import (
    agenda,
    auth,
    dashboard,
    events,
    health,
    ideas,
    people,
    spaces,
    tasks,
)
from app.core.body_limit import BodySizeLimit
from app.core.config import Settings, get_settings
from app.core.ratelimit import limiter
from app.core.request_log import RequestLog, log_as_json
from app.services.errors import DomainError

logger = logging.getLogger(__name__)
CONFLICT_DETAIL = "This changed at the same time elsewhere. Refresh and try again."


def _domain_error_handler(request: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, DomainError)
    return JSONResponse(status_code=exc.status_code, content={"detail": exc.detail})


def _integrity_error_handler(request: Request, exc: Exception) -> JSONResponse:
    """The database refused a write the services' own checks let through,
    usually two requests racing (double tap, two tabs) on a unique index.
    Answer like the service would have: 409 for duplicates or a row that
    vanished meanwhile, 422 for a broken rule, instead of a bare 500.
    Always logged: a 422 here means a service is missing its own check.
    """
    if not isinstance(exc, IntegrityError):
        raise exc
    cause = exc.orig
    where = f"{request.method} {request.url.path}"
    if isinstance(cause, pg_errors.CheckViolation):
        logger.warning("DB check refused %s: %s", where, cause)
        return JSONResponse(status_code=422, content={"detail": "Invalid value"})
    if isinstance(cause, pg_errors.UniqueViolation | pg_errors.ForeignKeyViolation):
        logger.warning("DB conflict on %s: %s", where, cause)
        return JSONResponse(status_code=409, content={"detail": CONFLICT_DETAIL})
    logger.error("Unexpected integrity error on %s", where, exc_info=exc)
    return JSONResponse(status_code=500, content={"detail": "Internal Server Error"})


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()
    # The API docs describe every route: off unless API_DOCS=true (B1).
    docs = settings.api_docs
    # check_origin runs on every route: the CSRF guard for state-changing requests.
    app = FastAPI(
        title="Organizy API",
        version="0.1.0",
        dependencies=[Depends(check_origin)],
        docs_url="/docs" if docs else None,
        redoc_url="/redoc" if docs else None,
        openapi_url="/openapi.json" if docs else None,
    )
    # An oversized body is refused before anything reads it (B13).
    app.add_middleware(BodySizeLimit)
    # Added last = outermost: refused requests are logged too.
    app.add_middleware(RequestLog)
    if settings.json_logs:
        log_as_json()
    app.state.limiter = limiter
    app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)
    # Services raise NotFoundError / ConflictError / InvalidError -> 404/409/422.
    app.add_exception_handler(DomainError, _domain_error_handler)
    app.add_exception_handler(IntegrityError, _integrity_error_handler)

    # Public routes: /health, /ready and /api/auth/login only.
    app.include_router(health.router)
    app.include_router(auth.public_router, prefix="/api")

    # Everything else goes on this router, so new routes are protected by default
    # (tests/api/test_auth.py fails if one isn't).
    api = APIRouter(prefix="/api", dependencies=[Depends(require_session)])
    api.include_router(auth.router)
    api.include_router(spaces.router)
    api.include_router(tasks.router)
    api.include_router(agenda.router)
    api.include_router(events.router)
    api.include_router(ideas.router)
    api.include_router(people.router)
    api.include_router(dashboard.router)
    app.include_router(api)
    return app


app = create_app()
