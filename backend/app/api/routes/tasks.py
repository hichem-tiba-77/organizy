"""Tasks and steps (PROPOSAL §3). Thin: the rules live in services.tasks."""

import uuid
from datetime import date
from typing import Annotated

from fastapi import APIRouter, Query, Response, status

from app.api.deps import ClockDep, DbDep
from app.schemas.common import OrderIn
from app.schemas.events import PeopleIn
from app.schemas.tasks import (
    OccurrenceIn,
    OccurrenceOut,
    RecurrenceIn,
    StepCreate,
    StepMutationOut,
    StepUpdate,
    TaskCreate,
    TaskDetailOut,
    TaskMove,
    TaskOrder,
    TaskOut,
    TaskStatus,
    TaskUpdate,
)
from app.services import tasks as service

router = APIRouter(tags=["tasks"])

NOT_FOUND = {404: {"description": "Not found"}}


# --- Tasks -------------------------------------------------------------------


@router.get("/tasks", response_model=list[TaskOut])
def list_tasks(
    db: DbDep,
    space_id: uuid.UUID | None = None,
    department_id: uuid.UUID | None = None,
    no_department: bool = False,
    task_status: Annotated[list[TaskStatus] | None, Query(alias="status")] = None,
    due_from: date | None = None,
    due_to: date | None = None,
    person_id: uuid.UUID | None = None,
):
    tasks = service.list_tasks(
        db,
        space_id=space_id,
        department_id=department_id,
        no_department=no_department,
        statuses=task_status,
        due_from=due_from,
        due_to=due_to,
        person_id=person_id,
    )
    return [TaskOut.of(task) for task in tasks]


@router.post(
    "/tasks",
    response_model=TaskDetailOut,
    status_code=status.HTTP_201_CREATED,
    responses=NOT_FOUND,
)
def create_task(body: TaskCreate, db: DbDep, clock: ClockDep):
    return TaskDetailOut.of(service.create_task(db, clock, body.model_dump()))


@router.put("/tasks/order", response_model=list[TaskOut], responses=NOT_FOUND)
def reorder_tasks(body: TaskOrder, db: DbDep):
    tasks = service.reorder_tasks(db, body.space_id, body.department_id, body.ids)
    return [TaskOut.of(task) for task in tasks]


@router.get("/tasks/{task_id}", response_model=TaskDetailOut, responses=NOT_FOUND)
def get_task(task_id: uuid.UUID, db: DbDep):
    return TaskDetailOut.of(service.get_task(db, task_id))


@router.patch("/tasks/{task_id}", response_model=TaskDetailOut, responses=NOT_FOUND)
def update_task(task_id: uuid.UUID, body: TaskUpdate, db: DbDep, clock: ClockDep):
    return TaskDetailOut.of(service.update_task(db, clock, task_id, body.changes()))


@router.delete(
    "/tasks/{task_id}", status_code=status.HTTP_204_NO_CONTENT, responses=NOT_FOUND
)
def delete_task(task_id: uuid.UUID, db: DbDep) -> Response:
    service.delete_task(db, task_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/tasks/{task_id}/complete", response_model=TaskDetailOut, responses=NOT_FOUND
)
def complete_task(task_id: uuid.UUID, db: DbDep, clock: ClockDep):
    return TaskDetailOut.of(service.complete_task(db, clock, task_id))


@router.post(
    "/tasks/{task_id}/reopen",
    response_model=TaskDetailOut,
    responses=NOT_FOUND | {409: {"description": "Task is not done"}},
)
def reopen_task(task_id: uuid.UUID, db: DbDep, clock: ClockDep):
    return TaskDetailOut.of(service.reopen_task(db, clock, task_id))


@router.post("/tasks/{task_id}/move", response_model=TaskDetailOut, responses=NOT_FOUND)
def move_task(task_id: uuid.UUID, body: TaskMove, db: DbDep):
    task = service.move_task(db, task_id, body.space_id, body.department_id)
    return TaskDetailOut.of(task)


@router.put(
    "/tasks/{task_id}/people", response_model=TaskDetailOut, responses=NOT_FOUND
)
def set_task_people(task_id: uuid.UUID, body: PeopleIn, db: DbDep):
    return TaskDetailOut.of(service.set_task_people(db, task_id, body.person_ids))


# --- Recurrence ----------------------------------------------------------------


@router.put(
    "/tasks/{task_id}/recurrence", response_model=TaskDetailOut, responses=NOT_FOUND
)
def set_recurrence(task_id: uuid.UUID, body: RecurrenceIn, db: DbDep):
    return TaskDetailOut.of(service.set_recurrence(db, task_id, body.model_dump()))


@router.delete(
    "/tasks/{task_id}/recurrence",
    response_model=TaskDetailOut,
    responses=NOT_FOUND | {409: {"description": "Task is not recurring"}},
)
def clear_recurrence(task_id: uuid.UUID, db: DbDep):
    return TaskDetailOut.of(service.clear_recurrence(db, task_id))


@router.put(
    "/tasks/{task_id}/occurrences/{on}",
    response_model=OccurrenceOut,
    responses=NOT_FOUND,
)
def set_occurrence(
    task_id: uuid.UUID, on: date, body: OccurrenceIn, db: DbDep, clock: ClockDep
):
    return service.set_occurrence(db, clock, task_id, on, body.done)


# --- Steps -------------------------------------------------------------------


@router.post(
    "/tasks/{task_id}/steps",
    response_model=StepMutationOut,
    status_code=status.HTTP_201_CREATED,
    responses=NOT_FOUND,
)
def add_step(task_id: uuid.UUID, body: StepCreate, db: DbDep, clock: ClockDep):
    step = service.add_step(db, clock, task_id, body.model_dump())
    return StepMutationOut.of(step, service.get_task(db, task_id))


@router.put(
    "/tasks/{task_id}/steps/order", response_model=TaskDetailOut, responses=NOT_FOUND
)
def reorder_steps(task_id: uuid.UUID, body: OrderIn, db: DbDep):
    return TaskDetailOut.of(service.reorder_steps(db, task_id, body.ids))


@router.patch("/steps/{step_id}", response_model=StepMutationOut, responses=NOT_FOUND)
def update_step(step_id: uuid.UUID, body: StepUpdate, db: DbDep, clock: ClockDep):
    step = service.update_step(db, clock, step_id, body.changes())
    return StepMutationOut.of(step, service.get_task(db, step.task_id))


@router.delete("/steps/{step_id}", response_model=TaskOut, responses=NOT_FOUND)
def delete_step(step_id: uuid.UUID, db: DbDep):
    """Returns the parent task with its new progress (the step is gone)."""
    return TaskOut.of(service.delete_step(db, step_id))
