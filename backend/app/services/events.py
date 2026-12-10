"""Timed events: one-off, optional space, linked people (SPEC Today)."""

import uuid
from datetime import date
from typing import Any

from sqlalchemy import delete, select
from sqlalchemy.orm import Session, selectinload

from app.models import Event, Person, Space
from app.services.errors import InvalidError, NotFoundError


def _event_query():
    return (
        select(Event)
        .options(selectinload(Event.people))
        .execution_options(populate_existing=True)
    )


def get_event(db: Session, event_id: uuid.UUID) -> Event:
    event = db.scalar(_event_query().where(Event.id == event_id))
    if event is None:
        raise NotFoundError("Event not found")
    return event


def list_events(
    db: Session,
    *,
    start: date | None = None,
    end: date | None = None,
    space_id: uuid.UUID | None = None,
    person_id: uuid.UUID | None = None,
) -> list[Event]:
    query = _event_query()
    if start is not None:
        query = query.where(Event.date >= start)
    if end is not None:
        query = query.where(Event.date <= end)
    if space_id is not None:
        query = query.where(Event.space_id == space_id)
    if person_id is not None:
        query = query.where(Event.people.any(Person.id == person_id))
    return list(db.scalars(query.order_by(Event.date, Event.start_time, Event.title)))


def load_people(db: Session, person_ids: list[uuid.UUID]) -> list[Person]:
    """The people for these ids (deduplicated), or InvalidError for unknown ids."""
    wanted = list(dict.fromkeys(person_ids))
    if not wanted:
        return []
    people = {p.id: p for p in db.scalars(select(Person).where(Person.id.in_(wanted)))}
    if len(people) != len(wanted):
        raise InvalidError("Person not found")
    return [people[person_id] for person_id in wanted]


def _ensure_space(db: Session, space_id: uuid.UUID | None) -> None:
    if space_id is not None and db.get(Space, space_id) is None:
        raise NotFoundError("Space not found")


def create_event(db: Session, data: dict[str, Any]) -> Event:
    person_ids = data.pop("person_ids", [])
    _ensure_space(db, data.get("space_id"))
    event = Event(**data)
    event.people = load_people(db, person_ids)
    db.add(event)
    db.commit()
    return get_event(db, event.id)


def update_event(db: Session, event_id: uuid.UUID, changes: dict[str, Any]) -> Event:
    event = get_event(db, event_id)
    if "space_id" in changes:
        _ensure_space(db, changes["space_id"])
    start = changes.get("start_time", event.start_time)
    end = changes.get("end_time", event.end_time)
    if end is not None and end < start:
        raise InvalidError("end_time must not be before start_time")
    for field, value in changes.items():
        setattr(event, field, value)
    db.commit()
    return get_event(db, event_id)


def set_event_people(
    db: Session, event_id: uuid.UUID, person_ids: list[uuid.UUID]
) -> Event:
    event = get_event(db, event_id)
    event.people = load_people(db, person_ids)
    db.commit()
    return get_event(db, event_id)


def delete_event(db: Session, event_id: uuid.UUID) -> None:
    result = db.execute(delete(Event).where(Event.id == event_id))
    if result.rowcount == 0:
        db.rollback()
        raise NotFoundError("Event not found")
    db.commit()
