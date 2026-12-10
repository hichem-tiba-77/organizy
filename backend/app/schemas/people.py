"""Request/response schemas for the People book."""

import datetime as dt
import uuid
from typing import Annotated, Literal, Self

from pydantic import (
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    TypeAdapter,
    model_validator,
)

from app.schemas.common import PatchModel, trimmed
from app.schemas.events import EventOut
from app.schemas.tasks import TaskOut

ContactKind = Literal["email", "phone"]
Relation = Literal["father", "mother", "brother", "sister", "spouse", "child", "other"]
TagKind = Literal["hobby", "like", "dislike"]
FullName = trimmed(120)
Nickname = trimmed(60)
Label = trimmed(50)
Notes = Annotated[str, Field(max_length=10_000)]
_EMAIL = TypeAdapter(EmailStr)


# --- Birthday ----------------------------------------------------------------


class BirthdayIn(BaseModel):
    """Day and month are required; the year is optional (age shown only with it)."""

    model_config = ConfigDict(extra="forbid")

    day: Annotated[int, Field(ge=1, le=31)]
    month: Annotated[int, Field(ge=1, le=12)]
    year: Annotated[int, Field(ge=1900, le=2100)] | None = None

    @model_validator(mode="after")
    def _real_date(self) -> Self:
        # 2000 is a leap year, so Feb 29 is valid when the year is unknown.
        try:
            dt.date(self.year or 2000, self.month, self.day)
        except ValueError as exc:
            raise ValueError("Not a real date") from exc
        return self


class PersonBirthdayOut(BaseModel):
    day: int
    month: int
    year: int | None
    next: dt.date  # next occurrence on or after today (Feb 29 -> Feb 28)
    age_next: int | None  # the age they turn then


# --- Small collections ---------------------------------------------------------


class ContactIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    kind: ContactKind
    label: Label | None = None
    value: trimmed(200)
    is_main: bool = False

    @model_validator(mode="after")
    def _valid_email(self) -> Self:
        if self.kind == "email":
            self.value = _EMAIL.validate_python(self.value)
        return self


def _one_main_per_kind(contacts: list[ContactIn]) -> None:
    for kind in ("email", "phone"):
        if sum(1 for c in contacts if c.kind == kind and c.is_main) > 1:
            raise ValueError(f"Only one main {kind}")


class ContactsIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    contacts: list[ContactIn]

    @model_validator(mode="after")
    def _mains(self) -> Self:
        _one_main_per_kind(self.contacts)
        return self


class ContactOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    kind: ContactKind
    label: str | None
    value: str
    value_e164: str | None
    is_main: bool


class FamilyEntry(BaseModel):
    model_config = ConfigDict(extra="forbid", from_attributes=True)
    name: trimmed(120)
    relation: Relation


class FamilyIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    family: list[FamilyEntry]


class TagEntry(BaseModel):
    model_config = ConfigDict(extra="forbid", from_attributes=True)
    kind: TagKind
    value: trimmed(50)


class TagsIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    tags: list[TagEntry]


class CustomField(BaseModel):
    model_config = ConfigDict(extra="forbid", from_attributes=True)
    label: Label
    value: trimmed(500)


class CustomFieldsIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    custom_fields: list[CustomField]


class SpacesIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    space_ids: list[uuid.UUID]


# --- Contact log ----------------------------------------------------------------


class ContactLogCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    date: dt.date | None = None  # default: today (server time zone)
    text: trimmed(2000)


class ContactLogUpdate(PatchModel):
    date: dt.date | None = None
    text: trimmed(2000) | None = None


class ContactLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    person_id: uuid.UUID
    date: dt.date
    text: str
    created_at: dt.datetime


# --- Person --------------------------------------------------------------------


class PersonCreate(BaseModel):
    """Everything can be given at once (quick add), or filled in later."""

    model_config = ConfigDict(extra="forbid")

    full_name: FullName
    nickname: Nickname | None = None
    birthday: BirthdayIn | None = None
    notes: Notes | None = None
    contacts: list[ContactIn] = []
    family: list[FamilyEntry] = []
    tags: list[TagEntry] = []
    custom_fields: list[CustomField] = []
    space_ids: list[uuid.UUID] = []

    @model_validator(mode="after")
    def _mains(self) -> Self:
        _one_main_per_kind(self.contacts)
        return self


class PersonUpdate(PatchModel):
    nullable = frozenset({"nickname", "birthday", "notes"})

    full_name: FullName | None = None
    nickname: Nickname | None = None
    birthday: BirthdayIn | None = None
    notes: Notes | None = None


class MainPhone(BaseModel):
    value: str
    e164: str | None  # for tel: and wa.me links


class PersonCard(BaseModel):
    """List item: the essentials for a person card."""

    id: uuid.UUID
    full_name: str
    nickname: str | None
    photo_url: str | None
    birthday: PersonBirthdayOut | None
    main_email: str | None
    main_phone: MainPhone | None
    space_ids: list[uuid.UUID]
    tags: list[TagEntry]
    last_contacted: dt.date | None


class PersonOut(BaseModel):
    """Full profile, with linked tasks (incl. waiting on them) and events."""

    id: uuid.UUID
    full_name: str
    nickname: str | None
    photo_url: str | None
    birthday: PersonBirthdayOut | None
    notes: str | None
    contacts: list[ContactOut]
    family: list[FamilyEntry]
    tags: list[TagEntry]
    custom_fields: list[CustomField]
    space_ids: list[uuid.UUID]
    contact_logs: list[ContactLogOut]
    last_contacted: dt.date | None
    tasks: list[TaskOut]
    events: list[EventOut]
    created_at: dt.datetime
    updated_at: dt.datetime


class TagSuggestion(BaseModel):
    kind: TagKind
    value: str
    count: int  # how many people have it
