"""Request/response schemas for tasks and steps.

`progress` only exists on the output side: clients can never send it
(extra="forbid" turns an attempt into a 422).
"""

import uuid
from datetime import date, datetime
from typing import TYPE_CHECKING, Annotated, Literal, Self

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.common import PatchModel, trimmed
from app.services.progress import display_progress

if TYPE_CHECKING:
    from app.models import Step, Task

Priority = Literal["low", "medium", "high"]
TaskStatus = Literal["todo", "in_progress", "waiting", "done"]
Weight = Literal[1, 2, 3]  # Small, Medium, Large
TaskTitle = trimmed(200)
StepTitle = trimmed(200)
WaitingOnText = trimmed(200)
Description = Annotated[str, Field(max_length=10_000)]


# --- Steps -------------------------------------------------------------------


class StepCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: StepTitle
    weight: Weight = 1
    due_date: date | None = None


class StepUpdate(PatchModel):
    nullable = frozenset({"due_date"})

    title: StepTitle | None = None
    weight: Weight | None = None
    done: bool | None = None
    due_date: date | None = None


class StepOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    task_id: uuid.UUID
    title: str
    weight: int
    done: bool
    done_at: datetime | None
    due_date: date | None
    position: int


# --- Tasks -------------------------------------------------------------------


class TaskCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    space_id: uuid.UUID
    department_id: uuid.UUID | None = None
    title: TaskTitle
    description: Description | None = None
    due_date: date | None = None
    priority: Priority = "medium"
    status: TaskStatus = "todo"
    waiting_on_person_id: uuid.UUID | None = None
    waiting_on_text: WaitingOnText | None = None
    nudge_on: date | None = None


class TaskUpdate(PatchModel):
    """Space/department changes go through /move; status rules live in services."""

    nullable = frozenset(
        {
            "description",
            "due_date",
            "waiting_on_person_id",
            "waiting_on_text",
            "nudge_on",
        }
    )

    title: TaskTitle | None = None
    description: Description | None = None
    due_date: date | None = None
    priority: Priority | None = None
    status: TaskStatus | None = None
    waiting_on_person_id: uuid.UUID | None = None
    waiting_on_text: WaitingOnText | None = None
    nudge_on: date | None = None


class TaskMove(BaseModel):
    model_config = ConfigDict(extra="forbid")
    space_id: uuid.UUID
    department_id: uuid.UUID | None = None


class TaskOrder(BaseModel):
    model_config = ConfigDict(extra="forbid")
    space_id: uuid.UUID
    department_id: uuid.UUID | None
    ids: list[uuid.UUID]


class TaskOut(BaseModel):
    id: uuid.UUID
    space_id: uuid.UUID
    department_id: uuid.UUID | None
    title: str
    description: str | None
    due_date: date | None
    priority: Priority
    status: TaskStatus
    progress: int  # 100 when done, otherwise the step-based value
    completed_at: datetime | None
    waiting_on_person_id: uuid.UUID | None
    waiting_on_text: str | None
    nudge_on: date | None
    is_recurring: bool
    position: int
    steps_total: int
    steps_done: int
    created_at: datetime
    updated_at: datetime

    @classmethod
    def of(cls, task: "Task") -> Self:
        steps = task.steps
        return cls(
            id=task.id,
            space_id=task.space_id,
            department_id=task.department_id,
            title=task.title,
            description=task.description,
            due_date=task.due_date,
            priority=task.priority,
            status=task.status,
            progress=display_progress(task.status, task.progress),
            completed_at=task.completed_at,
            waiting_on_person_id=task.waiting_on_person_id,
            waiting_on_text=task.waiting_on_text,
            nudge_on=task.nudge_on,
            is_recurring=task.is_recurring,
            position=task.position,
            steps_total=len(steps),
            steps_done=sum(1 for step in steps if step.done),
            created_at=task.created_at,
            updated_at=task.updated_at,
        )


class TaskDetailOut(TaskOut):
    steps: list[StepOut]

    @classmethod
    def of(cls, task: "Task") -> Self:
        base = TaskOut.of(task).model_dump()
        return cls(**base, steps=[StepOut.model_validate(s) for s in task.steps])


class StepMutationOut(BaseModel):
    """A step change returns the step and its task's new progress and status,
    so the UI can reconcile its optimistic update in one go."""

    step: StepOut
    task: TaskOut

    @classmethod
    def of(cls, step: "Step", task: "Task") -> Self:
        return cls(step=StepOut.model_validate(step), task=TaskOut.of(task))
