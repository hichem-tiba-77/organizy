"""Ideas inbox: quick capture, archive, convert into a task (decision 26).

- The global list shows open ideas, newest first; ideas of archived spaces are
  hidden unless that space is asked for.
- Converting creates the task and marks the idea `converted` in ONE transaction;
  the task links back through source_idea_id. Deleting the task later keeps the
  idea (converted_task_id becomes NULL).
"""

import uuid
from typing import Any

from sqlalchemy import delete, func, or_, select
from sqlalchemy.orm import Session

from app.core.clock import Clock
from app.models import Idea, Space, Task
from app.services import tasks as task_service
from app.services.errors import ConflictError, NotFoundError
from app.services.replay import already_created, with_id

TITLE_MAX = 200


def get_idea(db: Session, idea_id: uuid.UUID) -> Idea:
    idea = db.get(Idea, idea_id, populate_existing=True)
    if idea is None:
        raise NotFoundError("Idea not found")
    return idea


def list_ideas(
    db: Session,
    *,
    space_id: uuid.UUID | None = None,
    inbox: bool = False,
    status: str = "open",
) -> list[Idea]:
    query = select(Idea).where(Idea.status == status)
    if space_id is not None:
        query = query.where(Idea.space_id == space_id)
    elif inbox:
        query = query.where(Idea.space_id.is_(None))
    else:
        query = query.outerjoin(Space, Space.id == Idea.space_id).where(
            or_(Idea.space_id.is_(None), Space.archived_at.is_(None))
        )
    return list(db.scalars(query.order_by(Idea.created_at.desc(), Idea.id)))


def _ensure_space(db: Session, space_id: uuid.UUID | None) -> None:
    if space_id is not None and db.get(Space, space_id) is None:
        raise NotFoundError("Space not found")


def create_idea(
    db: Session,
    text: str,
    space_id: uuid.UUID | None,
    row_id: uuid.UUID | None = None,
) -> Idea:
    if already_created(db, Idea, row_id) is not None:
        return get_idea(db, row_id)
    _ensure_space(db, space_id)
    # clock_timestamp(): the real insert time, so several captures in one
    # transaction still sort newest first (now() is fixed per transaction).
    idea = Idea(
        **with_id(row_id),
        text=text,
        space_id=space_id,
        created_at=func.clock_timestamp(),
    )
    db.add(idea)
    db.commit()
    return get_idea(db, idea.id)


def update_idea(db: Session, idea_id: uuid.UUID, changes: dict[str, Any]) -> Idea:
    idea = get_idea(db, idea_id)
    if "space_id" in changes:
        _ensure_space(db, changes["space_id"])
    if "status" in changes and idea.status == "converted":
        raise ConflictError("Idea already converted")
    for field, value in changes.items():
        setattr(idea, field, value)
    db.commit()
    return get_idea(db, idea_id)


def delete_idea(db: Session, idea_id: uuid.UUID) -> None:
    result = db.execute(delete(Idea).where(Idea.id == idea_id))
    if result.rowcount == 0:
        db.rollback()
        raise NotFoundError("Idea not found")
    db.commit()


def _title_from(text: str) -> str:
    first_line = text.strip().splitlines()[0].strip()
    if len(first_line) <= TITLE_MAX:
        return first_line
    return first_line[: TITLE_MAX - 1].rstrip() + "…"


def convert_idea(
    db: Session,
    clock: Clock,
    idea_id: uuid.UUID,
    *,
    space_id: uuid.UUID,
    department_id: uuid.UUID | None,
    title: str | None,
    task_id: uuid.UUID | None = None,
) -> tuple[Idea, Task]:
    idea = get_idea(db, idea_id)
    if idea.status == "converted":
        # The same request again: its first answer was lost (services/replay.py).
        if task_id is not None and idea.converted_task_id == task_id:
            return idea, task_service.get_task(db, task_id)
        raise ConflictError("Idea already converted")
    task_title = title or _title_from(idea.text)
    task = task_service.build_task(
        db,
        clock,
        {
            "id": task_id,
            "space_id": space_id,
            "department_id": department_id,
            "title": task_title,
            "description": idea.text if idea.text != task_title else None,
        },
    )
    task.source_idea_id = idea.id
    idea.status = "converted"
    idea.converted_task_id = task.id
    db.commit()
    return get_idea(db, idea_id), task_service.get_task(db, task.id)
