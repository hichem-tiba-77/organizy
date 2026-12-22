"""Today page (agenda), pins, day overview and /meta."""

import datetime as dt
import uuid
from typing import TYPE_CHECKING, Literal, Self

from pydantic import BaseModel, ConfigDict, model_validator

from app.schemas.common import ClientId
from app.schemas.events import EventOut
from app.schemas.tasks import TaskOut

if TYPE_CHECKING:
    from app.models import Pin


class MetaOut(BaseModel):
    timezone: str
    week_start: str
    today: dt.date  # the server's "today" in TZ: the UI never trusts the device clock
    phone_prefix: str  # what a phone without a country code is read as, e.g. "+213"


# --- Pins --------------------------------------------------------------------


class PinCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: ClientId = None
    date: dt.date
    task_id: uuid.UUID | None = None
    step_id: uuid.UUID | None = None

    @model_validator(mode="after")
    def _one_target(self) -> Self:
        if (self.task_id is None) == (self.step_id is None):
            raise ValueError("Give exactly one of task_id and step_id")
        return self


class PinUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    done: bool | None = None  # toggles the target task/step (can auto-complete)
    date: dt.date | None = None  # move the pin to another day


class PinOrder(BaseModel):
    model_config = ConfigDict(extra="forbid")
    date: dt.date
    ids: list[uuid.UUID]


class CarryOverIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    from_date: dt.date


class CarryOverOut(BaseModel):
    moved: int
    to_date: dt.date
    pin_ids: list[uuid.UUID]  # the pins that moved (Undo moves them back)


class PinOut(BaseModel):
    id: uuid.UUID
    date: dt.date
    position: int
    kind: Literal["task", "step"]
    task_id: uuid.UUID
    step_id: uuid.UUID | None
    title: str
    task_title: str | None  # the parent task, for step pins
    space_id: uuid.UUID
    space_archived: bool  # decision 16: pins into archived spaces still show
    done: bool  # derived from the target (decision 11)
    priority: Literal["low", "medium", "high"]  # the task's (a step's parent)
    # Task pins: its unchecked steps (checking the pin finishes the whole task,
    # so Today can say "2 steps still open"). Step pins: 0.
    open_steps: int

    @classmethod
    def of(cls, pin: "Pin") -> Self:
        if pin.step is not None:
            step, task = pin.step, pin.step.task
            kind, title, task_title, done = "step", step.title, task.title, step.done
        else:
            step, task = None, pin.task
            assert task is not None
            kind, title, task_title = "task", task.title, None
            done = task.status == "done"
        open_steps = 0 if step else sum(1 for s in task.steps if not s.done)
        return cls(
            id=pin.id,
            date=pin.date,
            position=pin.position,
            kind=kind,
            task_id=task.id,
            step_id=step.id if step else None,
            title=title,
            task_title=task_title,
            space_id=task.space_id,
            space_archived=task.space.archived_at is not None,
            done=done,
            priority=task.priority,
            open_steps=open_steps,
        )


# --- Agenda ------------------------------------------------------------------


class AgendaBirthdayOut(BaseModel):
    person_id: uuid.UUID
    full_name: str
    nickname: str | None
    date: dt.date
    age: int | None  # the age they turn; None when the birth year is unknown


class RoutineItem(BaseModel):
    """One recurring occurrence on a day (computed, not stored)."""

    task_id: uuid.UUID
    title: str
    space_id: uuid.UUID
    date: dt.date
    done: bool


class AgendaOut(BaseModel):
    date: dt.date
    is_today: bool
    events: list[EventOut]
    birthdays: list[AgendaBirthdayOut]
    routine: list[RoutineItem]
    pins: list[PinOut]
    suggestions: list[TaskOut]  # due that day, not pinned (decision 14)
    previous_day_unfinished: int  # banner when yesterday has open pins (dec. 17)


class PlanOut(BaseModel):
    """Open tasks to pin to a day, each listed once in the first group that fits."""

    overdue: list[TaskOut]
    due: list[TaskOut]  # due that day
    soon: list[TaskOut]  # not late, due within 3 days after (or before) it
    waiting: list[TaskOut]  # waiting, nudge due by that day
    important: list[TaskOut]  # high priority
    in_progress: list[TaskOut]
    other: list[TaskOut]  # the rest (at most 30)


class DayOverview(BaseModel):
    date: dt.date
    events: int
    birthdays: int
    routine: int
    routine_done: int
    pins: int
    pins_done: int
    # Open tasks due that day (not recurring, not in an archived space).
    due: int
