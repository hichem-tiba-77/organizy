"""Request/response schemas for the ideas inbox."""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict

from app.schemas.common import ClientId, PatchModel, trimmed
from app.schemas.tasks import TaskDetailOut, TaskTitle

IdeaText = trimmed(5000)


class IdeaCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: ClientId = None
    text: IdeaText
    space_id: uuid.UUID | None = None


class IdeaUpdate(PatchModel):
    """`converted` is set only by POST /convert, never by hand."""

    nullable = frozenset({"space_id"})

    text: IdeaText | None = None
    space_id: uuid.UUID | None = None
    status: Literal["open", "archived"] | None = None


class IdeaConvert(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: ClientId = None  # of the new task
    space_id: uuid.UUID
    department_id: uuid.UUID | None = None
    title: TaskTitle | None = None  # default: the idea's first line


class IdeaOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    text: str
    space_id: uuid.UUID | None
    status: Literal["open", "archived", "converted"]
    converted_task_id: uuid.UUID | None
    created_at: datetime
    updated_at: datetime


class IdeaConvertOut(BaseModel):
    idea: IdeaOut
    task: TaskDetailOut
