"""Spaces and departments: the rules routers must not know about.

- Names are unique ignoring case (spaces globally, departments per space); the
  unique indexes back this up, the check here gives a clean 409.
- New items go to the end (max position + 1). Reorders take the full ordered id
  list; ids left out keep their relative order after the listed ones.
- Archive hides a space and keeps every row. Delete relies on the schema's
  ON DELETE rules: departments, tasks, steps, ideas and pins go; events keep
  existing with space_id NULL; people only lose the link.
- Deleting a department never deletes tasks: the composite FK nulls only
  department_id, so they land in "No department" of the same space.
"""

import uuid
from typing import Any

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session, selectinload

from app.core.clock import Clock
from app.models import Department, Event, Idea, Space, Step, Task, person_spaces
from app.services.errors import ConflictError, NotFoundError
from app.services.ordering import apply_order as _apply_order
from app.services.ordering import next_position as _next_position
from app.services.replay import already_created, with_id

SPACE_NAME_TAKEN = "A space with this name already exists"
DEPARTMENT_NAME_TAKEN = "A department with this name already exists in this space"


# --- Helpers -----------------------------------------------------------------


def _space_query():
    return (
        select(Space)
        .options(selectinload(Space.departments))
        .execution_options(populate_existing=True)
    )


def _ensure_space_name_free(
    db: Session, name: str, exclude: uuid.UUID | None = None
) -> None:
    query = select(Space.id).where(func.lower(Space.name) == func.lower(name))
    if exclude is not None:
        query = query.where(Space.id != exclude)
    if db.scalar(query) is not None:
        raise ConflictError(SPACE_NAME_TAKEN)


def _ensure_department_name_free(
    db: Session, space_id: uuid.UUID, name: str, exclude: uuid.UUID | None = None
) -> None:
    query = select(Department.id).where(
        Department.space_id == space_id,
        func.lower(Department.name) == func.lower(name),
    )
    if exclude is not None:
        query = query.where(Department.id != exclude)
    if db.scalar(query) is not None:
        raise ConflictError(DEPARTMENT_NAME_TAKEN)


# --- Spaces ------------------------------------------------------------------


def list_spaces(db: Session, include_archived: bool = False) -> list[Space]:
    query = _space_query().order_by(Space.position, Space.created_at)
    if not include_archived:
        query = query.where(Space.archived_at.is_(None))
    return list(db.scalars(query))


def get_space(db: Session, space_id: uuid.UUID) -> Space:
    space = db.scalar(_space_query().where(Space.id == space_id))
    if space is None:
        raise NotFoundError("Space not found")
    return space


def create_space(
    db: Session, *, name: str, color: str, icon: str, row_id: uuid.UUID | None = None
) -> Space:
    if already_created(db, Space, row_id) is not None:
        return get_space(db, row_id)
    _ensure_space_name_free(db, name)
    space = Space(
        **with_id(row_id),
        name=name,
        color=color,
        icon=icon,
        position=_next_position(db, Space.position),
    )
    db.add(space)
    db.commit()
    return get_space(db, space.id)


def update_space(db: Session, space_id: uuid.UUID, changes: dict[str, Any]) -> Space:
    space = get_space(db, space_id)
    if "name" in changes:
        _ensure_space_name_free(db, changes["name"], exclude=space.id)
    for field, value in changes.items():
        setattr(space, field, value)
    db.commit()
    return get_space(db, space_id)


def archive_space(db: Session, clock: Clock, space_id: uuid.UUID) -> Space:
    space = get_space(db, space_id)
    if space.archived_at is None:  # archiving twice keeps the first date
        space.archived_at = clock.now_utc()
        db.commit()
    return get_space(db, space_id)


def unarchive_space(db: Session, space_id: uuid.UUID) -> Space:
    space = get_space(db, space_id)
    if space.archived_at is not None:
        space.archived_at = None
        db.commit()
    return get_space(db, space_id)


def reorder_spaces(db: Session, ids: list[uuid.UUID]) -> list[Space]:
    spaces = list_spaces(db, include_archived=True)
    _apply_order(spaces, ids)
    db.commit()
    return list_spaces(db, include_archived=True)


def delete_preview(db: Session, space_id: uuid.UUID) -> dict[str, int]:
    get_space(db, space_id)

    def count(query) -> int:
        return db.scalar(query) or 0

    return {
        "tasks": count(select(func.count()).where(Task.space_id == space_id)),
        "steps": count(
            select(func.count())
            .select_from(Step)
            .join(Task, Step.task_id == Task.id)
            .where(Task.space_id == space_id)
        ),
        "ideas": count(select(func.count()).where(Idea.space_id == space_id)),
        "departments": count(
            select(func.count()).where(Department.space_id == space_id)
        ),
        "events_unlinked": count(
            select(func.count()).where(Event.space_id == space_id)
        ),
        "people_unlinked": count(
            select(func.count()).where(person_spaces.c.space_id == space_id)
        ),
    }


def delete_space(db: Session, space_id: uuid.UUID) -> None:
    result = db.execute(delete(Space).where(Space.id == space_id))
    if result.rowcount == 0:
        db.rollback()
        raise NotFoundError("Space not found")
    db.commit()


# --- Departments -------------------------------------------------------------


def get_department(db: Session, department_id: uuid.UUID) -> Department:
    department = db.get(Department, department_id, populate_existing=True)
    if department is None:
        raise NotFoundError("Department not found")
    return department


def create_department(
    db: Session, space_id: uuid.UUID, *, name: str, row_id: uuid.UUID | None = None
) -> Department:
    get_space(db, space_id)
    existing = already_created(db, Department, row_id, space_id=space_id)
    if existing is not None:
        return existing
    _ensure_department_name_free(db, space_id, name)
    department = Department(
        **with_id(row_id),
        space_id=space_id,
        name=name,
        position=_next_position(
            db, Department.position, Department.space_id == space_id
        ),
    )
    db.add(department)
    db.commit()
    return get_department(db, department.id)


def update_department(
    db: Session, department_id: uuid.UUID, changes: dict[str, Any]
) -> Department:
    department = get_department(db, department_id)
    if "name" in changes:
        _ensure_department_name_free(
            db, department.space_id, changes["name"], exclude=department.id
        )
    for field, value in changes.items():
        setattr(department, field, value)
    db.commit()
    return get_department(db, department_id)


def delete_department(db: Session, department_id: uuid.UUID) -> None:
    result = db.execute(delete(Department).where(Department.id == department_id))
    if result.rowcount == 0:
        db.rollback()
        raise NotFoundError("Department not found")
    db.commit()


def reorder_departments(
    db: Session, space_id: uuid.UUID, ids: list[uuid.UUID]
) -> list[Department]:
    space = get_space(db, space_id)
    _apply_order(space.departments, ids)
    db.commit()
    return get_space(db, space_id).departments
