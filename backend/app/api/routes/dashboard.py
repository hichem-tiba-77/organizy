"""Home dashboard and global search (PROPOSAL §3, Dashboard / search)."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Query

from app.api.deps import ClockDep, DbDep, SettingsDep
from app.schemas.agenda import PinOut
from app.schemas.dashboard import DashboardOut, SearchOut
from app.schemas.events import EventOut
from app.schemas.tasks import TaskOut
from app.services import dashboard as dashboard_service
from app.services import search as search_service
from app.services.errors import InvalidError

router = APIRouter()


@router.get(
    "/dashboard",
    response_model=DashboardOut,
    tags=["dashboard"],
    responses={404: {"description": "Space not found"}},
)
def get_dashboard(
    db: DbDep,
    clock: ClockDep,
    settings: SettingsDep,
    space_id: uuid.UUID | None = None,
):
    data = dashboard_service.dashboard(db, clock, settings.week_start_iso, space_id)
    preview = data["today_preview"]
    return DashboardOut(
        **{
            **data,
            "active": [TaskOut.of(t) for t in data["active"]],
            "important": [TaskOut.of(t) for t in data["important"]],
            "today_preview": {
                "events": [EventOut.of(e) for e in preview["events"]],
                "pins": [PinOut.of(p) for p in preview["pins"]],
                "routine": preview["routine"],
            },
        }
    )


@router.get("/search", response_model=SearchOut, tags=["search"])
def search(
    db: DbDep,
    q: Annotated[str, Query(max_length=100)],
    limit: Annotated[int, Query(ge=1, le=20)] = 5,
):
    if not q.strip():
        raise InvalidError("Type something to search")
    return search_service.search(db, q, limit)
