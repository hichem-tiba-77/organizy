"""People book (PROPOSAL §3). Thin: the rules live in services.people/photos."""

import uuid
from datetime import date
from typing import Annotated, Literal

from fastapi import APIRouter, File, Header, Response, UploadFile, status
from fastapi.responses import FileResponse

from app.api.deps import ClockDep, DbDep, StorageDep
from app.models import Person
from app.schemas.events import EventOut
from app.schemas.people import (
    ContactLogCreate,
    ContactLogOut,
    ContactLogUpdate,
    ContactOut,
    ContactsIn,
    CustomField,
    CustomFieldsIn,
    FamilyEntry,
    FamilyIn,
    MainPhone,
    PersonCard,
    PersonCreate,
    PersonOut,
    PersonUpdate,
    SpacesIn,
    TagEntry,
    TagsIn,
    TagSuggestion,
)
from app.schemas.tasks import TaskOut
from app.services import people as service
from app.services import photos as photo_service

router = APIRouter(tags=["people"])

NOT_FOUND = {404: {"description": "Not found"}}


def _photo_url(person: Person) -> str | None:
    """Versioned per upload, so every avatar of this person reloads a new photo."""
    if not person.photo_key:
        return None
    version = photo_service.etag(person.photo_key).strip('"')[:12]
    return f"/api/people/{person.id}/photo?v={version}"


def _card(person: Person, today: date) -> PersonCard:
    main = {c.kind: c for c in person.contacts if c.is_main}
    phone = main.get("phone")
    return PersonCard(
        id=person.id,
        full_name=person.full_name,
        nickname=person.nickname,
        photo_url=_photo_url(person),
        birthday=service.birthday_view(person, today),
        main_email=main["email"].value if "email" in main else None,
        main_phone=(
            MainPhone(value=phone.value, e164=phone.value_e164) if phone else None
        ),
        space_ids=service.person_space_ids(person),
        tags=[TagEntry.model_validate(t) for t in person.tags],
        last_contacted=service.last_contacted(person),
    )


def _profile(db, person: Person, today: date) -> PersonOut:
    return PersonOut(
        id=person.id,
        full_name=person.full_name,
        nickname=person.nickname,
        photo_url=_photo_url(person),
        birthday=service.birthday_view(person, today),
        notes=person.notes,
        contacts=[ContactOut.model_validate(c) for c in person.contacts],
        family=[FamilyEntry.model_validate(f) for f in person.family],
        tags=[TagEntry.model_validate(t) for t in person.tags],
        custom_fields=[CustomField.model_validate(f) for f in person.custom_fields],
        space_ids=service.person_space_ids(person),
        contact_logs=[ContactLogOut.model_validate(log) for log in person.contact_logs],
        last_contacted=service.last_contacted(person),
        tasks=[TaskOut.of(t) for t in service.linked_tasks(db, person.id)],
        events=[EventOut.of(e) for e in service.linked_events(db, person.id)],
        created_at=person.created_at,
        updated_at=person.updated_at,
    )


# --- People --------------------------------------------------------------------


@router.get("/people", response_model=list[PersonCard])
def list_people(
    db: DbDep,
    clock: ClockDep,
    q: str | None = None,
    space_id: uuid.UUID | None = None,
    personal: bool = False,
    tag: str | None = None,
    tag_kind: Literal["hobby", "like", "dislike"] | None = None,
    sort: Literal["name", "birthday", "last_contacted"] = "name",
):
    people = service.list_people(
        db,
        clock,
        q=q,
        space_id=space_id,
        personal=personal,
        tag=tag,
        tag_kind=tag_kind,
        sort=sort,
    )
    today = clock.today()
    return [_card(person, today) for person in people]


@router.get("/people/tags", response_model=list[TagSuggestion])
def tag_suggestions(
    db: DbDep,
    kind: Literal["hobby", "like", "dislike"] | None = None,
    q: str | None = None,
):
    return service.tag_suggestions(db, kind, q)


@router.post("/people", response_model=PersonOut, status_code=status.HTTP_201_CREATED)
def create_person(body: PersonCreate, db: DbDep, clock: ClockDep):
    person = service.create_person(db, body.model_dump())
    return _profile(db, person, clock.today())


@router.get("/people/{person_id}", response_model=PersonOut, responses=NOT_FOUND)
def get_person(person_id: uuid.UUID, db: DbDep, clock: ClockDep):
    return _profile(db, service.get_person(db, person_id), clock.today())


@router.patch("/people/{person_id}", response_model=PersonOut, responses=NOT_FOUND)
def update_person(person_id: uuid.UUID, body: PersonUpdate, db: DbDep, clock: ClockDep):
    person = service.update_person(db, person_id, body.changes())
    return _profile(db, person, clock.today())


@router.delete(
    "/people/{person_id}", status_code=status.HTTP_204_NO_CONTENT, responses=NOT_FOUND
)
def delete_person(person_id: uuid.UUID, db: DbDep, storage: StorageDep) -> Response:
    service.delete_person(db, storage, person_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# --- Whole-list replace ---------------------------------------------------------


@router.put(
    "/people/{person_id}/contacts", response_model=PersonOut, responses=NOT_FOUND
)
def replace_contacts(
    person_id: uuid.UUID, body: ContactsIn, db: DbDep, clock: ClockDep
):
    entries = [c.model_dump() for c in body.contacts]
    return _profile(db, service.replace_contacts(db, person_id, entries), clock.today())


@router.put("/people/{person_id}/family", response_model=PersonOut, responses=NOT_FOUND)
def replace_family(person_id: uuid.UUID, body: FamilyIn, db: DbDep, clock: ClockDep):
    entries = [f.model_dump() for f in body.family]
    return _profile(db, service.replace_family(db, person_id, entries), clock.today())


@router.put("/people/{person_id}/tags", response_model=PersonOut, responses=NOT_FOUND)
def replace_tags(person_id: uuid.UUID, body: TagsIn, db: DbDep, clock: ClockDep):
    entries = [t.model_dump() for t in body.tags]
    return _profile(db, service.replace_tags(db, person_id, entries), clock.today())


@router.put(
    "/people/{person_id}/custom-fields", response_model=PersonOut, responses=NOT_FOUND
)
def replace_custom_fields(
    person_id: uuid.UUID, body: CustomFieldsIn, db: DbDep, clock: ClockDep
):
    entries = [f.model_dump() for f in body.custom_fields]
    person = service.replace_custom_fields(db, person_id, entries)
    return _profile(db, person, clock.today())


@router.put("/people/{person_id}/spaces", response_model=PersonOut, responses=NOT_FOUND)
def replace_spaces(person_id: uuid.UUID, body: SpacesIn, db: DbDep, clock: ClockDep):
    person = service.replace_spaces(db, person_id, body.space_ids)
    return _profile(db, person, clock.today())


# --- Contact log -------------------------------------------------------------------


@router.post(
    "/people/{person_id}/logs",
    response_model=ContactLogOut,
    status_code=status.HTTP_201_CREATED,
    responses=NOT_FOUND,
)
def add_log(person_id: uuid.UUID, body: ContactLogCreate, db: DbDep, clock: ClockDep):
    return service.add_log(db, clock, person_id, body.date, body.text)


@router.patch(
    "/contact-logs/{log_id}", response_model=ContactLogOut, responses=NOT_FOUND
)
def update_log(log_id: uuid.UUID, body: ContactLogUpdate, db: DbDep):
    return service.update_log(db, log_id, body.changes())


@router.delete(
    "/contact-logs/{log_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=NOT_FOUND,
)
def delete_log(log_id: uuid.UUID, db: DbDep) -> Response:
    service.delete_log(db, log_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# --- Photo --------------------------------------------------------------------------


@router.put(
    "/people/{person_id}/photo",
    response_model=PersonOut,
    responses=NOT_FOUND
    | {413: {"description": "Over 5 MB"}, 415: {"description": "Not JPEG/PNG/WebP"}},
)
def upload_photo(
    person_id: uuid.UUID,
    file: Annotated[UploadFile, File()],
    db: DbDep,
    clock: ClockDep,
    storage: StorageDep,
):
    data = file.file.read(photo_service.MAX_BYTES + 1)  # never read more than that
    person = photo_service.set_photo(db, storage, person_id, data)
    return _profile(db, person, clock.today())


@router.get(
    "/people/{person_id}/photo",
    response_class=FileResponse,
    responses=NOT_FOUND | {304: {"description": "Not modified"}},
)
def get_photo(
    person_id: uuid.UUID,
    db: DbDep,
    storage: StorageDep,
    if_none_match: Annotated[str | None, Header()] = None,
):
    key = photo_service.photo_key(db, storage, person_id)
    etag = photo_service.etag(key)
    headers = {"ETag": etag, "Cache-Control": "private, no-cache"}
    if if_none_match == etag:
        return Response(status_code=status.HTTP_304_NOT_MODIFIED, headers=headers)
    return FileResponse(storage.path(key), media_type="image/jpeg", headers=headers)


@router.delete(
    "/people/{person_id}/photo",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=NOT_FOUND,
)
def delete_photo(person_id: uuid.UUID, db: DbDep, storage: StorageDep) -> Response:
    photo_service.delete_photo(db, storage, person_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
