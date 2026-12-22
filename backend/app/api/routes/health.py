"""Probes (public, no auth): /health = is the app up with its database (Docker,
the phone's online check); /ready = and is the database schema the one this code
expects (after a deploy).
"""

import logging
from functools import lru_cache
from pathlib import Path
from typing import Annotated, Literal

from alembic.config import Config
from alembic.script import ScriptDirectory
from fastapi import APIRouter, Depends, Response, status
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.api.deps import get_db

logger = logging.getLogger(__name__)

router = APIRouter(tags=["health"])


class HealthOut(BaseModel):
    status: Literal["ok", "error"]
    database: Literal["ok", "unavailable"]


@router.get(
    "/health",
    response_model=HealthOut,
    responses={503: {"model": HealthOut, "description": "Database unreachable"}},
)
def health(db: Annotated[Session, Depends(get_db)], response: Response) -> HealthOut:
    try:
        db.execute(text("SELECT 1"))
    except SQLAlchemyError:
        logger.exception("Health check: database unreachable")
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
        return HealthOut(status="error", database="unavailable")
    return HealthOut(status="ok", database="ok")


class ReadyOut(BaseModel):
    status: Literal["ok", "error"]
    schema_: Literal["current", "behind", "unavailable"] = Field(alias="schema")


@lru_cache
def _newest_migration() -> str | None:
    root = Path(__file__).resolve().parents[3]  # holds alembic/ (repo and image)
    config = Config()
    config.set_main_option("script_location", str(root / "alembic"))
    return ScriptDirectory.from_config(config).get_current_head()


@router.get(
    "/ready",
    response_model=ReadyOut,
    responses={503: {"model": ReadyOut, "description": "Not ready"}},
)
def ready(db: Annotated[Session, Depends(get_db)], response: Response) -> ReadyOut:
    try:
        found = db.scalar(text("SELECT version_num FROM alembic_version"))
    except SQLAlchemyError:
        logger.exception("Readiness check: database unreachable or empty")
        state = "unavailable"
    else:
        state = "current" if found == _newest_migration() else "behind"
    if state == "current":
        return ReadyOut(status="ok", schema=state)
    response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    return ReadyOut(status="error", schema=state)
