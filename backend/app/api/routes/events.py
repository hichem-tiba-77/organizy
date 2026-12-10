"""Events (PROPOSAL §3). Thin: the rules live in services.events."""

import uuid
from datetime import date
from typing import Annotated

from fastapi import APIRouter, Query, Response, status

from app.api.deps import DbDep
from app.schemas.events import EventCreate, EventOut, EventUpdate, PeopleIn
from app.services import events as service

router = APIRouter(tags=["events"])

NOT_FOUND = {404: {"description": "Not found"}}


@router.get("/events", response_model=list[EventOut])
def list_events(
    db: DbDep,
    start: Annotated[date | None, Query(alias="from")] = None,
    end: Annotated[date | None, Query(alias="to")] = None,
    space_id: uuid.UUID | None = None,
    person_id: uuid.UUID | None = None,
):
    events = service.list_events(
        db, start=start, end=end, space_id=space_id, person_id=person_id
    )
    return [EventOut.of(event) for event in events]


@router.post(
    "/events",
    response_model=EventOut,
    status_code=status.HTTP_201_CREATED,
    responses=NOT_FOUND,
)
def create_event(body: EventCreate, db: DbDep):
    return EventOut.of(service.create_event(db, body.model_dump()))


@router.get("/events/{event_id}", response_model=EventOut, responses=NOT_FOUND)
def get_event(event_id: uuid.UUID, db: DbDep):
    return EventOut.of(service.get_event(db, event_id))


@router.patch("/events/{event_id}", response_model=EventOut, responses=NOT_FOUND)
def update_event(event_id: uuid.UUID, body: EventUpdate, db: DbDep):
    return EventOut.of(service.update_event(db, event_id, body.changes()))


@router.put("/events/{event_id}/people", response_model=EventOut, responses=NOT_FOUND)
def set_event_people(event_id: uuid.UUID, body: PeopleIn, db: DbDep):
    return EventOut.of(service.set_event_people(db, event_id, body.person_ids))


@router.delete(
    "/events/{event_id}", status_code=status.HTTP_204_NO_CONTENT, responses=NOT_FOUND
)
def delete_event(event_id: uuid.UUID, db: DbDep) -> Response:
    service.delete_event(db, event_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
