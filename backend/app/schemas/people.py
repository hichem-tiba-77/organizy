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

from app.schemas.common import ClientId, PatchModel, trimmed
from app.schemas.events import EventOut
from app.schemas.tasks import TaskOut
from app.services.profiles import normalize_profile

ContactKind = Literal[
    "email",
    "phone",
    "instagram",
    "linkedin",
    "facebook",
    "tiktok",
    "telegram",
    "website",
]
Relation = Literal[
    "father",
    "mother",
    "brother",
    "sister",
    "spouse",
    "fiance",
    "child",
    "grandfather",
    "grandmother",
    "uncle",
    "aunt",
    "cousin",
    "nephew",
    "niece",
    "in_law",
    "friend",
    "best_friend",
    "other",
]
TagKind = Literal["hobby", "like", "dislike"]
LogKind = Literal["call", "meeting", "message", "other"]
Year = Annotated[int, Field(ge=1900, le=2100)]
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
    def _valid_value(self) -> Self:
        if self.kind == "email":
            self.value = _EMAIL.validate_python(self.value)
        else:
            self.value = normalize_profile(self.kind, self.value)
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
    """A family member or friend: a name, the relation, an optional short note
    ("mother's side") and an optional link to their own profile in the book."""

    model_config = ConfigDict(extra="forbid")
    name: trimmed(120)
    relation: Relation
    note: trimmed(80) | None = None
    person_id: uuid.UUID | None = None


class FamilyBacklink(BaseModel):
    """Someone who lists this person in their own family and friends: on this
    profile it reads "<relation> of <full_name>" (e.g. "Best friend of Rania")."""

    person_id: uuid.UUID
    full_name: str
    relation: Relation


class FamilyIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    family: list[FamilyEntry]


class JobEntry(BaseModel):
    """Where they work or worked (decision 34)."""

    model_config = ConfigDict(extra="forbid", from_attributes=True)
    company: trimmed(120)
    role: trimmed(120) | None = None
    start_year: Year | None = None
    end_year: Year | None = None
    is_current: bool = False

    @model_validator(mode="after")
    def _years(self) -> Self:
        if self.is_current and self.end_year is not None:
            raise ValueError("A current job has no end year")
        if self.start_year and self.end_year and self.end_year < self.start_year:
            raise ValueError("The end year is before the start year")
        return self


class JobsIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    jobs: list[JobEntry]


class WorkOut(BaseModel):
    """The current job, for the person card."""

    company: str
    role: str | None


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


Details = trimmed(10_000)


class ContactLogCreate(BaseModel):
    """How we talked, a one-line summary (text) and what was said (details)."""

    model_config = ConfigDict(extra="forbid")
    id: ClientId = None
    date: dt.date | None = None  # default: today (server time zone)
    kind: LogKind = "other"
    text: trimmed(2000)
    details: Details | None = None


class ContactLogUpdate(PatchModel):
    nullable = frozenset({"details"})

    date: dt.date | None = None
    kind: LogKind | None = None
    text: trimmed(2000) | None = None
    details: Details | None = None


class ContactLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    person_id: uuid.UUID
    date: dt.date
    kind: LogKind
    text: str
    details: str | None
    created_at: dt.datetime


# --- Notes (decision 35) ---------------------------------------------------------

NoteText = trimmed(10_000)


class NoteCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: ClientId = None
    text: NoteText
    pinned: bool = False


class NoteUpdate(PatchModel):
    text: NoteText | None = None
    pinned: bool | None = None


class NoteOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    person_id: uuid.UUID
    text: str
    pinned: bool
    created_at: dt.datetime
    updated_at: dt.datetime


# --- Person --------------------------------------------------------------------


class PersonCreate(BaseModel):
    """Everything can be given at once (quick add), or filled in later."""

    model_config = ConfigDict(extra="forbid")

    id: ClientId = None
    full_name: FullName
    nickname: Nickname | None = None
    birthday: BirthdayIn | None = None
    # Quick add: becomes the person's first note.
    notes: Notes | None = None
    contacts: list[ContactIn] = []
    family: list[FamilyEntry] = []
    jobs: list[JobEntry] = []
    tags: list[TagEntry] = []
    custom_fields: list[CustomField] = []
    space_ids: list[uuid.UUID] = []

    @model_validator(mode="after")
    def _mains(self) -> Self:
        _one_main_per_kind(self.contacts)
        return self


class PersonUpdate(PatchModel):
    nullable = frozenset({"nickname", "birthday"})

    full_name: FullName | None = None
    nickname: Nickname | None = None
    birthday: BirthdayIn | None = None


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
    main_instagram: str | None
    work: WorkOut | None  # the current job, if any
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
    main_instagram: str | None
    work: WorkOut | None  # the current job, if any
    notes: list[NoteOut]
    contacts: list[ContactOut]
    family: list[FamilyEntry]
    linked_from: list[FamilyBacklink]  # who lists this person as family/friend
    jobs: list[JobEntry]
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
