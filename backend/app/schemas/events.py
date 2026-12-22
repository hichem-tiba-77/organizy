"""Request/response schemas for timed events (one-off in v1)."""

import datetime as dt
import uuid
from typing import TYPE_CHECKING, Annotated, Self

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.schemas.common import ClientId, PatchModel, trimmed

if TYPE_CHECKING:
    from app.models import Event

EventTitle = trimmed(200)
Location = trimmed(200)
Notes = Annotated[str, Field(max_length=10_000)]


def _check_times(start: dt.time | None, end: dt.time | None) -> None:
    if start is not None and end is not None and end < start:
        raise ValueError("end_time must not be before start_time")


class EventCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: ClientId = None
    title: EventTitle
    date: dt.date
    start_time: dt.time
    end_time: dt.time | None = None
    location: Location | None = None
    notes: Notes | None = None
    space_id: uuid.UUID | None = None
    person_ids: list[uuid.UUID] = []

    @model_validator(mode="after")
    def _times(self) -> Self:
        _check_times(self.start_time, self.end_time)
        return self


class EventUpdate(PatchModel):
    nullable = frozenset({"end_time", "location", "notes", "space_id"})

    title: EventTitle | None = None
    date: dt.date | None = None
    start_time: dt.time | None = None
    end_time: dt.time | None = None
    location: Location | None = None
    notes: Notes | None = None
    space_id: uuid.UUID | None = None


class PeopleIn(BaseModel):
    """Whole-list replace of linked people."""

    model_config = ConfigDict(extra="forbid")
    person_ids: list[uuid.UUID]


class EventOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str
    date: dt.date
    start_time: dt.time
    end_time: dt.time | None
    location: str | None
    notes: str | None
    space_id: uuid.UUID | None
    person_ids: list[uuid.UUID]
    created_at: dt.datetime
    updated_at: dt.datetime

    @classmethod
    def of(cls, event: "Event") -> Self:
        return cls(
            id=event.id,
            title=event.title,
            date=event.date,
            start_time=event.start_time,
            end_time=event.end_time,
            location=event.location,
            notes=event.notes,
            space_id=event.space_id,
            person_ids=[person.id for person in event.people],
            created_at=event.created_at,
            updated_at=event.updated_at,
        )
