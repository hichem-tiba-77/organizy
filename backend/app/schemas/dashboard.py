"""Home dashboard (one round-trip for Home) and global search."""

import datetime as dt
import uuid
from typing import Literal

from pydantic import BaseModel

from app.schemas.agenda import PinOut, RoutineItem
from app.schemas.events import EventOut
from app.schemas.tasks import Priority, TaskOut, TaskStatus


class DueItem(BaseModel):
    """A task, or a step shown with its parent task (decision 18)."""

    kind: Literal["task", "step"]
    task_id: uuid.UUID
    step_id: uuid.UUID | None
    title: str
    task_title: str | None  # the parent task, for steps
    due_date: dt.date
    space_id: uuid.UUID
    priority: Priority
    status: TaskStatus
    progress: int


class WaitingItem(BaseModel):
    task_id: uuid.UUID
    title: str
    space_id: uuid.UUID
    waiting_on_person_id: uuid.UUID | None
    waiting_on_name: str | None  # the person's name or the free text
    nudge_on: dt.date | None
    is_late: bool  # the nudge date has passed: shown in red


class UpcomingBirthday(BaseModel):
    person_id: uuid.UUID
    full_name: str
    nickname: str | None
    photo_url: str | None
    date: dt.date
    age: int | None  # the age they turn (decision 20)
    days_until: int


class SpaceSummary(BaseModel):
    id: uuid.UUID
    name: str
    color: str
    icon: str | None
    open_tasks: int
    total_tasks: int  # recurring templates excluded
    average_progress: int | None  # done = 100 (decision 21); None without tasks


class TodayPreview(BaseModel):
    events: list[EventOut]
    pins: list[PinOut]
    routine: list[RoutineItem]


class Focus(BaseModel):
    overdue: int
    today: int
    waiting_late: int


class DashboardOut(BaseModel):
    today: dt.date
    week_end: dt.date  # "this week" = tomorrow .. week_end (decision 19)
    focus: Focus
    overdue: list[DueItem]
    due_today: list[DueItem]
    this_week: list[DueItem]
    waiting: list[WaitingItem]
    active: list[TaskOut]
    important: list[TaskOut]  # high priority, no due date, not started
    birthdays: list[UpcomingBirthday]
    spaces: list[SpaceSummary]
    today_preview: TodayPreview


# --- Search --------------------------------------------------------------------


class SearchHit(BaseModel):
    id: uuid.UUID
    title: str
    subtitle: str | None  # space name, nickname, event date, idea status...
    space_id: uuid.UUID | None
    archived: bool  # in an archived space (or an archived space itself)


class SearchOut(BaseModel):
    tasks: list[SearchHit]
    spaces: list[SearchHit]
    people: list[SearchHit]
    ideas: list[SearchHit]
    events: list[SearchHit]
