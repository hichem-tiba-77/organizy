"""Task and step rules (SPEC "Progress and status rules", PROPOSAL decisions 4-10).

- tasks.progress caches the step-based value; it's recomputed on every step change
  and is never written by clients. Shown progress is 100 when done.
- Auto-done fires ONLY when checking a step takes progress from <100 to 100.
  Adding, unchecking, deleting or re-weighting steps never changes the status.
- Checking a step of a `todo` task moves it to `in_progress` (decision 4).
- done <-> completed_at always go together; leaving `waiting` clears
  waiting_on_* and nudge_on (decision 7); reopen goes to in_progress if any step
  is done, else todo (decision 8).
- Moving to another space resets the department to the one given in the target
  space, or "No department" (decision 10).
- A recurring template can't have steps or a due date.
"""

import uuid
from datetime import date
from typing import Any

from sqlalchemy import delete, select
from sqlalchemy.orm import Session, selectinload

from app.core.clock import Clock
from app.models import (
    Department,
    Person,
    RecurrenceRule,
    RecurringOccurrence,
    Space,
    Step,
    Task,
)
from app.services.errors import ConflictError, InvalidError, NotFoundError
from app.services.ordering import apply_order, next_position
from app.services.progress import step_progress
from app.services.recurrence import Rule, occurs_on
from app.services.replay import already_created, with_id

WAITING_FIELDS = ("waiting_on_person_id", "waiting_on_text", "nudge_on")


# --- Loading -----------------------------------------------------------------


def _task_query():
    return (
        select(Task)
        .options(
            selectinload(Task.steps),
            selectinload(Task.recurrence_rule),
            selectinload(Task.people),
        )
        .execution_options(populate_existing=True)
    )


def get_task(db: Session, task_id: uuid.UUID) -> Task:
    task = db.scalar(_task_query().where(Task.id == task_id))
    if task is None:
        raise NotFoundError("Task not found")
    return task


def get_step(db: Session, step_id: uuid.UUID) -> Step:
    step = db.get(Step, step_id, populate_existing=True)
    if step is None:
        raise NotFoundError("Step not found")
    return step


def list_tasks(
    db: Session,
    *,
    space_id: uuid.UUID | None = None,
    department_id: uuid.UUID | None = None,
    no_department: bool = False,
    statuses: list[str] | None = None,
    due_from: date | None = None,
    due_to: date | None = None,
    person_id: uuid.UUID | None = None,
) -> list[Task]:
    query = _task_query().join(Space, Space.id == Task.space_id)
    if space_id is not None:
        query = query.where(Task.space_id == space_id)
    else:
        # Archived spaces' tasks are hidden everywhere (decision 16), unless
        # that space is asked for explicitly.
        query = query.where(Space.archived_at.is_(None))
    if department_id is not None:
        query = query.where(Task.department_id == department_id)
    if no_department:
        query = query.where(Task.department_id.is_(None))
    if statuses:
        query = query.where(Task.status.in_(statuses))
    if due_from is not None:
        query = query.where(Task.due_date >= due_from)
    if due_to is not None:
        query = query.where(Task.due_date <= due_to)
    if person_id is not None:
        query = query.where(Task.people.any(Person.id == person_id))
    query = query.order_by(Space.position, Task.position, Task.created_at)
    return list(db.scalars(query))


# --- Checks ------------------------------------------------------------------


def _ensure_space(db: Session, space_id: uuid.UUID) -> Space:
    space = db.get(Space, space_id)
    if space is None:
        raise NotFoundError("Space not found")
    return space


def _ensure_department_in_space(
    db: Session, space_id: uuid.UUID, department_id: uuid.UUID | None
) -> None:
    if department_id is None:
        return
    department = db.get(Department, department_id)
    if department is None or department.space_id != space_id:
        raise InvalidError("Department not found in this space")


def _ensure_person(db: Session, person_id: uuid.UUID | None) -> None:
    if person_id is not None and db.get(Person, person_id) is None:
        raise InvalidError("Person not found")


def _resolve_waiting(
    status: str, current: dict[str, Any], changes: dict[str, Any]
) -> dict[str, Any]:
    """The waiting fields after this change, or InvalidError."""
    if status != "waiting":
        if any(changes.get(field) is not None for field in WAITING_FIELDS):
            raise InvalidError("Waiting fields need the status 'waiting'")
        return dict.fromkeys(WAITING_FIELDS)
    merged = {field: changes.get(field, current.get(field)) for field in WAITING_FIELDS}
    if merged["waiting_on_person_id"] and merged["waiting_on_text"]:
        raise InvalidError("Waiting on a person or a text, not both")
    return merged


def _apply_status(task: Task, status: str, clock: Clock) -> None:
    """Set the status keeping completed_at and the waiting fields consistent."""
    if status == "done" and task.status != "done":
        task.completed_at = clock.now_utc()
    elif status != "done":
        task.completed_at = None
    if status != "waiting":
        for field in WAITING_FIELDS:
            setattr(task, field, None)
    task.status = status


def _recompute_progress(task: Task) -> int:
    task.progress = step_progress((s.weight, s.done) for s in task.steps)
    return task.progress


def _group_filter(space_id: uuid.UUID, department_id: uuid.UUID | None):
    department = (
        Task.department_id.is_(None)
        if department_id is None
        else Task.department_id == department_id
    )
    return (Task.space_id == space_id, department)


# --- Tasks -------------------------------------------------------------------


def create_task(db: Session, clock: Clock, data: dict[str, Any]) -> Task:
    if already_created(db, Task, data.get("id")) is None:
        data = {**data, "id": build_task(db, clock, data).id}
        db.commit()
    return get_task(db, data["id"])


def build_task(db: Session, clock: Clock, data: dict[str, Any]) -> Task:
    """Validate and add a new task to the session without committing, so callers
    (e.g. idea conversion) can make it part of a larger transaction.
    """
    data = dict(data)
    data.setdefault("status", "todo")
    data.update(with_id(data.pop("id", None)))
    _ensure_space(db, data["space_id"])
    _ensure_department_in_space(db, data["space_id"], data.get("department_id"))
    _ensure_person(db, data.get("waiting_on_person_id"))
    status = data.pop("status")
    waiting = _resolve_waiting(status, {}, data)
    data.update(waiting)

    task = Task(
        **data,
        status="todo",
        position=next_position(
            db,
            Task.position,
            *_group_filter(data["space_id"], data.get("department_id")),
        ),
    )
    _apply_status(task, status, clock)
    for field, value in waiting.items():
        setattr(task, field, value)
    db.add(task)
    db.flush()
    return task


def update_task(
    db: Session, clock: Clock, task_id: uuid.UUID, changes: dict[str, Any]
) -> Task:
    task = get_task(db, task_id)
    status = changes.pop("status", task.status)
    current = {field: getattr(task, field) for field in WAITING_FIELDS}
    waiting = _resolve_waiting(status, current, changes)
    for field in WAITING_FIELDS:
        changes.pop(field, None)
    _ensure_person(db, waiting["waiting_on_person_id"])
    if task.is_recurring and changes.get("due_date") is not None:
        raise InvalidError("Recurring tasks have no due date")

    for field, value in changes.items():
        setattr(task, field, value)
    _apply_status(task, status, clock)
    for field, value in waiting.items():
        setattr(task, field, value)
    db.commit()
    return get_task(db, task_id)


def complete_task(db: Session, clock: Clock, task_id: uuid.UUID) -> Task:
    task = get_task(db, task_id)
    if task.status != "done":
        _apply_status(task, "done", clock)
        db.commit()
    return get_task(db, task_id)


def reopen_task(db: Session, clock: Clock, task_id: uuid.UUID) -> Task:
    task = get_task(db, task_id)
    if task.status != "done":
        raise ConflictError("Task is not done")
    any_done = any(step.done for step in task.steps)
    _apply_status(task, "in_progress" if any_done else "todo", clock)
    db.commit()
    return get_task(db, task_id)


def move_task(
    db: Session,
    task_id: uuid.UUID,
    space_id: uuid.UUID,
    department_id: uuid.UUID | None,
) -> Task:
    task = get_task(db, task_id)
    _ensure_space(db, space_id)
    _ensure_department_in_space(db, space_id, department_id)
    if (task.space_id, task.department_id) != (space_id, department_id):
        task.position = next_position(
            db, Task.position, *_group_filter(space_id, department_id)
        )
        task.space_id = space_id
        task.department_id = department_id
        db.commit()
    return get_task(db, task_id)


def reorder_tasks(
    db: Session,
    space_id: uuid.UUID,
    department_id: uuid.UUID | None,
    ids: list[uuid.UUID],
) -> list[Task]:
    _ensure_space(db, space_id)
    group = _group_filter(space_id, department_id)
    query = _task_query().where(*group).order_by(Task.position, Task.created_at)
    tasks = list(db.scalars(query))
    apply_order(tasks, ids)
    db.commit()
    return list(db.scalars(_task_query().where(*group).order_by(Task.position)))


def delete_task(db: Session, task_id: uuid.UUID) -> None:
    result = db.execute(delete(Task).where(Task.id == task_id))
    if result.rowcount == 0:
        db.rollback()
        raise NotFoundError("Task not found")
    db.commit()


# --- Steps -------------------------------------------------------------------


def add_step(
    db: Session, clock: Clock, task_id: uuid.UUID, data: dict[str, Any]
) -> Step:
    """Add a step at the end. A step created already done (Undo of a delete) is
    not a check: the status never changes here, even if progress reaches 100.
    """
    row_id = data.pop("id", None)
    existing = already_created(db, Step, row_id, task_id=task_id)
    if existing is not None:
        return existing
    task = get_task(db, task_id)
    if task.is_recurring:
        raise InvalidError("Recurring tasks can't have steps")
    done = data.pop("done", False)
    step = Step(
        **data,
        **with_id(row_id),
        done=done,
        done_at=clock.now_utc() if done else None,
        position=next_position(db, Step.position, Step.task_id == task.id),
    )
    task.steps.append(step)
    _recompute_progress(task)  # no status change, even on a done task
    db.commit()
    return step


def update_step(
    db: Session, clock: Clock, step_id: uuid.UUID, changes: dict[str, Any]
) -> Step:
    step = get_step(db, step_id)
    task = get_task(db, step.task_id)
    step = next(s for s in task.steps if s.id == step_id)
    before = step_progress((s.weight, s.done) for s in task.steps)

    checked = False
    done = changes.pop("done", step.done)
    if done != step.done:
        step.done = done
        step.done_at = clock.now_utc() if done else None
        checked = done
    for field, value in changes.items():
        setattr(step, field, value)
    after = _recompute_progress(task)

    if checked:
        if task.status == "todo":
            task.status = "in_progress"
        # Auto-done: only this transition, and only on a check.
        if before < 100 and after == 100 and task.status != "done":
            _apply_status(task, "done", clock)
    db.commit()
    return step


def delete_step(db: Session, step_id: uuid.UUID) -> Task:
    step = get_step(db, step_id)
    task = get_task(db, step.task_id)
    task.steps.remove(next(s for s in task.steps if s.id == step_id))
    _recompute_progress(task)  # may reach 100, but never auto-completes
    db.commit()
    return get_task(db, task.id)


def reorder_steps(db: Session, task_id: uuid.UUID, ids: list[uuid.UUID]) -> Task:
    task = get_task(db, task_id)
    apply_order(task.steps, ids)
    db.commit()
    return get_task(db, task_id)


# --- Recurrence ----------------------------------------------------------------


def set_recurrence(db: Session, task_id: uuid.UUID, rule: dict[str, Any]) -> Task:
    """Make a task a recurring template (or change its rule). A template has no
    steps and no due date; its occurrences appear on their days by themselves.
    """
    task = get_task(db, task_id)
    if task.steps:
        raise InvalidError("A task with steps can't be recurring")
    if task.recurrence_rule is None:
        task.recurrence_rule = RecurrenceRule(**rule)
    else:
        for field, value in rule.items():
            setattr(task.recurrence_rule, field, value)
    task.is_recurring = True
    task.due_date = None
    db.commit()
    return get_task(db, task_id)


def clear_recurrence(db: Session, task_id: uuid.UUID) -> Task:
    task = get_task(db, task_id)
    if not task.is_recurring:
        raise ConflictError("Task is not recurring")
    task.recurrence_rule = None  # delete-orphan removes the rule
    task.is_recurring = False
    db.execute(
        delete(RecurringOccurrence).where(RecurringOccurrence.task_id == task_id)
    )
    db.commit()
    return get_task(db, task_id)


def set_occurrence(
    db: Session, clock: Clock, task_id: uuid.UUID, on: date, done: bool
) -> RecurringOccurrence:
    """Check or uncheck one day's occurrence: the only time a row is written."""
    task = get_task(db, task_id)
    if task.recurrence_rule is None:
        raise InvalidError("Task is not recurring")
    if not occurs_on(Rule.of(task.recurrence_rule), on):
        raise InvalidError("The task doesn't occur on that date")
    occurrence = db.scalar(
        select(RecurringOccurrence).where(
            RecurringOccurrence.task_id == task_id, RecurringOccurrence.date == on
        )
    )
    if occurrence is None:
        occurrence = RecurringOccurrence(task_id=task_id, date=on)
        db.add(occurrence)
    if done and not occurrence.done:
        occurrence.completed_at = clock.now_utc()
    elif not done:
        occurrence.completed_at = None
    occurrence.done = done
    db.commit()
    return occurrence


# --- People links --------------------------------------------------------------


def set_task_people(
    db: Session, task_id: uuid.UUID, person_ids: list[uuid.UUID]
) -> Task:
    from app.services.people import load_people

    task = get_task(db, task_id)
    task.people = load_people(db, person_ids)
    db.commit()
    return get_task(db, task_id)
