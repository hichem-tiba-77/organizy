"""Tiny ORM factories for tests. Fake data only (CLAUDE.md privacy rule)."""

from datetime import UTC, date, datetime, time

from sqlalchemy.orm import Session

from app.models import (
    Department,
    Event,
    Idea,
    Person,
    Pin,
    Space,
    Step,
    Task,
    person_spaces,
)
from app.services.progress import step_progress


def make_space(
    db: Session,
    name: str = "Horizon",
    *,
    color: str = "indigo",
    icon: str = "🚀",
    position: int = 0,
    archived: bool = False,
) -> Space:
    space = Space(
        name=name,
        color=color,
        icon=icon,
        position=position,
        archived_at=datetime(2026, 12, 1, tzinfo=UTC) if archived else None,
    )
    db.add(space)
    db.flush()
    return space


def make_department(
    db: Session, space: Space, name: str = "Events", *, position: int = 0
) -> Department:
    department = Department(space_id=space.id, name=name, position=position)
    db.add(department)
    db.flush()
    return department


def make_task(
    db: Session,
    space: Space,
    title: str = "English Coffee",
    *,
    department: Department | None = None,
    **fields,
) -> Task:
    if fields.get("status") == "done":
        fields.setdefault("completed_at", datetime(2026, 12, 1, tzinfo=UTC))
    task = Task(
        space_id=space.id,
        department_id=department.id if department else None,
        title=title,
        **fields,
    )
    db.add(task)
    db.flush()
    return task


def make_step(
    db: Session,
    task: Task,
    title: str = "Poster",
    weight: int = 1,
    *,
    done: bool = False,
    position: int = 0,
    **fields,
) -> Step:
    step = Step(
        task_id=task.id,
        title=title,
        weight=weight,
        done=done,
        done_at=datetime(2026, 12, 1, tzinfo=UTC) if done else None,
        position=position,
        **fields,
    )
    db.add(step)
    db.flush()
    # Keep the cached progress right, as the service would.
    db.refresh(task, ["steps"])
    task.progress = step_progress([(s.weight, s.done) for s in task.steps])
    db.flush()
    return step


def make_idea(db: Session, space: Space | None, text: str = "Quiz night") -> Idea:
    idea = Idea(text=text, space_id=space.id if space else None)
    db.add(idea)
    db.flush()
    return idea


def make_pin(db: Session, *, task: Task | None = None, step: Step | None = None) -> Pin:
    pin = Pin(
        date=date(2026, 12, 10),
        task_id=task.id if task else None,
        step_id=step.id if step else None,
    )
    db.add(pin)
    db.flush()
    return pin


def make_event(db: Session, space: Space | None, title: str = "Club meeting") -> Event:
    event = Event(
        title=title,
        date=date(2026, 12, 12),
        start_time=time(14, 0),
        space_id=space.id if space else None,
    )
    db.add(event)
    db.flush()
    return event


def make_person(
    db: Session, full_name: str = "Alex Example", *, spaces: tuple[Space, ...] = ()
) -> Person:
    person = Person(full_name=full_name)
    db.add(person)
    db.flush()
    for space in spaces:
        db.execute(
            person_spaces.insert().values(person_id=person.id, space_id=space.id)
        )
    db.flush()
    return person
