"""FastAPI application factory."""

from fastapi import APIRouter, Depends, FastAPI, Request
from fastapi.responses import JSONResponse
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded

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
from app.core.ratelimit import limiter
from app.services.errors import DomainError


def _domain_error_handler(request: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, DomainError)
    return JSONResponse(status_code=exc.status_code, content={"detail": exc.detail})


def create_app() -> FastAPI:
    # check_origin runs on every route: the CSRF guard for state-changing requests.
    app = FastAPI(
        title="Organizy API",
        version="0.1.0",
        dependencies=[Depends(check_origin)],
    )
    app.state.limiter = limiter
    app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)
    # Services raise NotFoundError / ConflictError / InvalidError -> 404/409/422.
    app.add_exception_handler(DomainError, _domain_error_handler)

    # Public routes: /health and /api/auth/login only.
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
