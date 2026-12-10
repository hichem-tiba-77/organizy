"""Request/response schemas for timed events."""

import uuid
from datetime import date, datetime, time
from typing import TYPE_CHECKING, Self

from pydantic import BaseModel, ConfigDict

if TYPE_CHECKING:
    from app.models import Event


class EventOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str
    date: date
    start_time: time
    end_time: time | None
    location: str | None
    notes: str | None
    space_id: uuid.UUID | None
    person_ids: list[uuid.UUID]
    created_at: datetime
    updated_at: datetime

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
