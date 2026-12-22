"""Today page (agenda), day overview, pins and /meta (PROPOSAL §3)."""

import uuid
from datetime import date
from typing import Annotated

from fastapi import APIRouter, Query, Response, status

from app.api.deps import ClockDep, DbDep, SettingsDep
from app.schemas.agenda import (
    AgendaOut,
    CarryOverIn,
    CarryOverOut,
    DayOverview,
    MetaOut,
    PinCreate,
    PinOrder,
    PinOut,
    PinUpdate,
    PlanOut,
)
from app.schemas.events import EventOut
from app.schemas.tasks import TaskOut
from app.services import agenda as agenda_service
from app.services import people as people_service
from app.services import pins as pin_service

router = APIRouter()

NOT_FOUND = {404: {"description": "Not found"}}
CONFLICT = {409: {"description": "Already pinned to that day"}}


@router.get("/meta", response_model=MetaOut, tags=["meta"])
def meta(settings: SettingsDep, clock: ClockDep):
    return MetaOut(
        timezone=settings.tz,
        week_start=settings.week_start,
        today=clock.today(),
        phone_prefix=people_service.default_phone_prefix(),
    )


@router.get("/agenda", response_model=AgendaOut, tags=["agenda"])
def get_agenda(
    db: DbDep, clock: ClockDep, day: Annotated[date | None, Query(alias="date")] = None
):
    data = agenda_service.agenda(db, clock, day or clock.today())
    return AgendaOut(
        **{
            **data,
            "events": [EventOut.of(e) for e in data["events"]],
            "pins": [PinOut.of(p) for p in data["pins"]],
            "suggestions": [TaskOut.of(t) for t in data["suggestions"]],
        }
    )


@router.get("/agenda/plan", response_model=PlanOut, tags=["agenda"])
def get_plan(
    db: DbDep, clock: ClockDep, day: Annotated[date | None, Query(alias="date")] = None
):
    groups = agenda_service.plan(db, clock, day or clock.today())
    return PlanOut(
        **{name: [TaskOut.of(t) for t in tasks] for name, tasks in groups.items()}
    )


@router.get("/agenda/overview", response_model=list[DayOverview], tags=["agenda"])
def get_overview(
    db: DbDep,
    clock: ClockDep,
    start: date | None = None,
    days: Annotated[int, Query(ge=1, le=31)] = 7,
):
    return agenda_service.overview(db, start or clock.today(), days)


# --- Pins --------------------------------------------------------------------


@router.post(
    "/pins",
    response_model=PinOut,
    status_code=status.HTTP_201_CREATED,
    responses=NOT_FOUND | CONFLICT,
    tags=["pins"],
)
def create_pin(body: PinCreate, db: DbDep):
    return PinOut.of(
        pin_service.create_pin(db, body.date, body.task_id, body.step_id, body.id)
    )


@router.put("/pins/order", response_model=list[PinOut], tags=["pins"])
def reorder_pins(body: PinOrder, db: DbDep):
    return [PinOut.of(p) for p in pin_service.reorder_pins(db, body.date, body.ids)]


@router.post("/pins/carry-over", response_model=CarryOverOut, tags=["pins"])
def carry_over(body: CarryOverIn, db: DbDep):
    moved, to_date, pin_ids = pin_service.carry_over(db, body.from_date)
    return CarryOverOut(moved=moved, to_date=to_date, pin_ids=pin_ids)


@router.patch(
    "/pins/{pin_id}",
    response_model=PinOut,
    responses=NOT_FOUND | CONFLICT,
    tags=["pins"],
)
def update_pin(pin_id: uuid.UUID, body: PinUpdate, db: DbDep, clock: ClockDep):
    pin = pin_service.update_pin(db, clock, pin_id, done=body.done, day=body.date)
    return PinOut.of(pin)


@router.delete(
    "/pins/{pin_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=NOT_FOUND,
    tags=["pins"],
)
def delete_pin(pin_id: uuid.UUID, db: DbDep) -> Response:
    pin_service.delete_pin(db, pin_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
