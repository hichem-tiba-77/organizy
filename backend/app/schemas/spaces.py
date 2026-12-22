"""Request/response schemas for spaces and departments."""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict

from app.schemas.common import ClientId, PatchModel, trimmed

# Must match app.models.space.SPACE_COLORS (checked by a unit test).
SpaceColor = Literal[
    "slate",
    "blue",
    "sky",
    "cyan",
    "teal",
    "indigo",
    "violet",
    "purple",
    "fuchsia",
    "pink",
]
# 60 = the UI's limit (CharsLeft in the board and space header).
SpaceName = trimmed(60)
DepartmentName = trimmed(60)
Icon = trimmed(64)  # an emoji or a lucide icon name


class DepartmentCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: ClientId = None
    name: DepartmentName


class DepartmentUpdate(PatchModel):
    name: DepartmentName | None = None


class DepartmentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    space_id: uuid.UUID
    name: str
    position: int


class SpaceCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: ClientId = None
    name: SpaceName
    color: SpaceColor
    icon: Icon


class SpaceUpdate(PatchModel):
    name: SpaceName | None = None
    color: SpaceColor | None = None
    icon: Icon | None = None


class SpaceOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    color: SpaceColor
    icon: str
    position: int
    archived_at: datetime | None
    created_at: datetime
    updated_at: datetime
    departments: list[DepartmentOut]


class SpaceDeletePreview(BaseModel):
    """What DELETE /spaces/{id} will remove, for the confirmation dialog."""

    tasks: int
    steps: int
    ideas: int
    departments: int
    events_unlinked: int  # kept, only their space link is cleared
    people_unlinked: int  # kept, only their link to this space is removed
