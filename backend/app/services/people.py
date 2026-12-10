"""People book rules (SPEC People, PROPOSAL §2 + decisions 23-25).

- Phones are stored as entered plus an E.164 copy (default region DZ) when the
  number parses; emails are validated by the schema.
- One main contact per kind: the first of a kind becomes main if none is marked.
- Tags are unique per person and kind, ignoring case.
- Small collections are replaced as whole lists (edit-in-place chip editors).
- Deleting a person, in one transaction: tasks waiting on them keep the name as
  free text; task/event/space links go; then the photo file is removed.
"""

import uuid
from datetime import date
from typing import Any

import phonenumbers
from sqlalchemy import Select, delete, func, or_, select, update
from sqlalchemy.orm import Session, selectinload

from app.core.clock import Clock
from app.core.storage import Storage
from app.models import (
    ContactLog,
    Event,
    Person,
    PersonContact,
    PersonCustomField,
    PersonFamily,
    PersonTag,
    Space,
    Task,
    task_people,
)
from app.services.birthdays import next_birthday
from app.services.errors import InvalidError, NotFoundError
from app.services.search import like_pattern

DEFAULT_PHONE_REGION = "DZ"


# --- Loading -----------------------------------------------------------------


def _person_query() -> Select:
    return (
        select(Person)
        .options(
            selectinload(Person.contacts),
            selectinload(Person.family),
            selectinload(Person.tags),
            selectinload(Person.custom_fields),
            selectinload(Person.contact_logs),
            selectinload(Person.spaces),
        )
        .execution_options(populate_existing=True)
    )


def get_person(db: Session, person_id: uuid.UUID) -> Person:
    person = db.scalar(_person_query().where(Person.id == person_id))
    if person is None:
        raise NotFoundError("Person not found")
    return person


def load_people(db: Session, person_ids: list[uuid.UUID]) -> list[Person]:
    """The people for these ids (deduplicated), or InvalidError for unknown ids."""
    wanted = list(dict.fromkeys(person_ids))
    if not wanted:
        return []
    found = {p.id: p for p in db.scalars(select(Person).where(Person.id.in_(wanted)))}
    if len(found) != len(wanted):
        raise InvalidError("Person not found")
    return [found[person_id] for person_id in wanted]


def last_contacted(person: Person) -> date | None:
    return max((log.date for log in person.contact_logs), default=None)


def birthday_view(person: Person, today: date) -> dict | None:
    if person.birth_day is None or person.birth_month is None:
        return None
    upcoming = next_birthday(person.birth_day, person.birth_month, today=today)
    return {
        "day": person.birth_day,
        "month": person.birth_month,
        "year": person.birth_year,
        "next": upcoming,
        "age_next": upcoming.year - person.birth_year if person.birth_year else None,
    }


def linked_tasks(db: Session, person_id: uuid.UUID) -> list[Task]:
    from app.services.tasks import _task_query  # shared loader options

    linked = select(task_people.c.task_id).where(task_people.c.person_id == person_id)
    query = (
        _task_query()
        .where(or_(Task.id.in_(linked), Task.waiting_on_person_id == person_id))
        .order_by(Task.status == "done", Task.due_date.nulls_last(), Task.title)
    )
    return list(db.scalars(query))


def linked_events(db: Session, person_id: uuid.UUID) -> list[Event]:
    query = (
        select(Event)
        .options(selectinload(Event.people))
        .where(Event.people.any(Person.id == person_id))
        .order_by(Event.date.desc(), Event.start_time)
    )
    return list(db.scalars(query))


# --- Collections ---------------------------------------------------------------


def e164(value: str) -> str | None:
    try:
        number = phonenumbers.parse(value, DEFAULT_PHONE_REGION)
    except phonenumbers.NumberParseException:
        return None
    if not phonenumbers.is_valid_number(number):
        return None
    return phonenumbers.format_number(number, phonenumbers.PhoneNumberFormat.E164)


def _contacts(entries: list[dict[str, Any]]) -> list[PersonContact]:
    has_main = {e["kind"] for e in entries if e.get("is_main")}
    rows = []
    for position, entry in enumerate(entries):
        is_main = entry.get("is_main", False)
        if entry["kind"] not in has_main:  # first of its kind becomes main
            is_main = True
            has_main.add(entry["kind"])
        rows.append(
            PersonContact(
                kind=entry["kind"],
                label=entry.get("label"),
                value=entry["value"],
                value_e164=e164(entry["value"]) if entry["kind"] == "phone" else None,
                is_main=is_main,
                position=position,
            )
        )
    return rows


def _tags(entries: list[dict[str, Any]]) -> list[PersonTag]:
    seen: set[tuple[str, str]] = set()
    rows = []
    for entry in entries:
        key = (entry["kind"], entry["value"].casefold())
        if key not in seen:
            seen.add(key)
            rows.append(PersonTag(kind=entry["kind"], value=entry["value"]))
    return rows


def _spaces(db: Session, space_ids: list[uuid.UUID]) -> list[Space]:
    wanted = list(dict.fromkeys(space_ids))
    found = {s.id: s for s in db.scalars(select(Space).where(Space.id.in_(wanted)))}
    if len(found) != len(wanted):
        raise InvalidError("Space not found")
    return [found[space_id] for space_id in wanted]


def _replace(db: Session, collection: list, rows: list) -> None:
    # Delete the old rows first: the unique indexes (one main per kind, tags
    # ignoring case) would otherwise see old and new rows side by side.
    collection.clear()
    db.flush()
    collection.extend(rows)


def _apply_birthday(person: Person, birthday: dict | None) -> None:
    person.birth_day = birthday["day"] if birthday else None
    person.birth_month = birthday["month"] if birthday else None
    person.birth_year = birthday.get("year") if birthday else None


# --- Person CRUD ---------------------------------------------------------------


def create_person(db: Session, data: dict[str, Any]) -> Person:
    person = Person(
        full_name=data["full_name"],
        nickname=data.get("nickname"),
        notes=data.get("notes"),
    )
    _apply_birthday(person, data.get("birthday"))
    person.contacts = _contacts(data.get("contacts", []))
    person.family = [
        PersonFamily(name=f["name"], relation=f["relation"], position=i)
        for i, f in enumerate(data.get("family", []))
    ]
    person.tags = _tags(data.get("tags", []))
    person.custom_fields = [
        PersonCustomField(label=f["label"], value=f["value"], position=i)
        for i, f in enumerate(data.get("custom_fields", []))
    ]
    person.spaces = _spaces(db, data.get("space_ids", []))
    db.add(person)
    db.commit()
    return get_person(db, person.id)


def update_person(db: Session, person_id: uuid.UUID, changes: dict[str, Any]) -> Person:
    person = get_person(db, person_id)
    if "birthday" in changes:
        _apply_birthday(person, changes.pop("birthday"))
    for field, value in changes.items():
        setattr(person, field, value)
    db.commit()
    return get_person(db, person_id)


def replace_contacts(db: Session, person_id: uuid.UUID, entries: list[dict]) -> Person:
    person = get_person(db, person_id)
    _replace(db, person.contacts, _contacts(entries))
    db.commit()
    return get_person(db, person_id)


def replace_family(db: Session, person_id: uuid.UUID, entries: list[dict]) -> Person:
    person = get_person(db, person_id)
    rows = [
        PersonFamily(name=e["name"], relation=e["relation"], position=i)
        for i, e in enumerate(entries)
    ]
    _replace(db, person.family, rows)
    db.commit()
    return get_person(db, person_id)


def replace_tags(db: Session, person_id: uuid.UUID, entries: list[dict]) -> Person:
    person = get_person(db, person_id)
    _replace(db, person.tags, _tags(entries))
    db.commit()
    return get_person(db, person_id)


def replace_custom_fields(
    db: Session, person_id: uuid.UUID, entries: list[dict]
) -> Person:
    person = get_person(db, person_id)
    rows = [
        PersonCustomField(label=e["label"], value=e["value"], position=i)
        for i, e in enumerate(entries)
    ]
    _replace(db, person.custom_fields, rows)
    db.commit()
    return get_person(db, person_id)


def replace_spaces(
    db: Session, person_id: uuid.UUID, space_ids: list[uuid.UUID]
) -> Person:
    person = get_person(db, person_id)
    person.spaces = _spaces(db, space_ids)
    db.commit()
    return get_person(db, person_id)


def delete_person(db: Session, storage: Storage, person_id: uuid.UUID) -> None:
    person = get_person(db, person_id)
    photo_key = person.photo_key
    # "Waiting on" keeps the person's name as free text (SPEC People).
    db.execute(
        update(Task)
        .where(Task.waiting_on_person_id == person_id)
        .values(waiting_on_text=person.full_name, waiting_on_person_id=None)
    )
    db.delete(person)
    db.commit()
    if photo_key:
        storage.delete(photo_key)


# --- List ------------------------------------------------------------------------


def list_people(
    db: Session,
    clock: Clock,
    *,
    q: str | None = None,
    space_id: uuid.UUID | None = None,
    personal: bool = False,
    tag: str | None = None,
    tag_kind: str | None = None,
    sort: str = "name",
) -> list[Person]:
    query = _person_query()
    if q:
        pattern = like_pattern(q.strip())
        query = query.where(
            or_(
                Person.full_name.ilike(pattern, escape="\\"),
                Person.nickname.ilike(pattern, escape="\\"),
            )
        )
    if space_id is not None:
        query = query.where(Person.spaces.any(Space.id == space_id))
    if personal:
        query = query.where(~Person.spaces.any())
    if tag:
        condition = func.lower(PersonTag.value) == tag.strip().lower()
        if tag_kind:
            condition = condition & (PersonTag.kind == tag_kind)
        query = query.where(Person.tags.any(condition))
    people = list(db.scalars(query.order_by(func.lower(Person.full_name), Person.id)))

    if sort == "birthday":
        today = clock.today()
        far = date.max

        def by_birthday(person: Person):
            view = birthday_view(person, today)
            return (view["next"] if view else far, person.full_name.lower())

        people.sort(key=by_birthday)
    elif sort == "last_contacted":

        def by_contact(person: Person):
            last = last_contacted(person)
            return (last is None, -(last.toordinal() if last else 0))

        people.sort(key=by_contact)
    return people


# --- Contact log -------------------------------------------------------------------


def get_log(db: Session, log_id: uuid.UUID) -> ContactLog:
    log = db.get(ContactLog, log_id, populate_existing=True)
    if log is None:
        raise NotFoundError("Contact log not found")
    return log


def add_log(
    db: Session, clock: Clock, person_id: uuid.UUID, on: date | None, text: str
) -> ContactLog:
    get_person(db, person_id)
    log = ContactLog(person_id=person_id, date=on or clock.today(), text=text)
    db.add(log)
    db.commit()
    return get_log(db, log.id)


def update_log(db: Session, log_id: uuid.UUID, changes: dict[str, Any]) -> ContactLog:
    log = get_log(db, log_id)
    for field, value in changes.items():
        setattr(log, field, value)
    db.commit()
    return get_log(db, log_id)


def delete_log(db: Session, log_id: uuid.UUID) -> None:
    result = db.execute(delete(ContactLog).where(ContactLog.id == log_id))
    if result.rowcount == 0:
        db.rollback()
        raise NotFoundError("Contact log not found")
    db.commit()


# --- Tag autocomplete -----------------------------------------------------------------


def tag_suggestions(
    db: Session, kind: str | None, q: str | None, limit: int = 20
) -> list[dict]:
    # One suggestion per value ignoring case; the capitalized spelling wins
    # ("Chess" over "chess": uppercase sorts first in the C collation).
    shown = func.min(PersonTag.value.collate("C"))
    query = select(PersonTag.kind, shown.label("value"), func.count().label("count"))
    if kind:
        query = query.where(PersonTag.kind == kind)
    if q:
        query = query.where(PersonTag.value.ilike(f"%{q.strip()}%"))
    query = (
        query.group_by(PersonTag.kind, func.lower(PersonTag.value))
        .order_by(func.count().desc(), shown)
        .limit(limit)
    )
    return [
        {"kind": row.kind, "value": row.value, "count": row.count}
        for row in db.execute(query)
    ]


def person_space_ids(person: Person) -> list[uuid.UUID]:
    return [space.id for space in person.spaces]
