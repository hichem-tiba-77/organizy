"""Tiny ORM factories for tests. Fake data only (CLAUDE.md privacy rule)."""

from datetime import UTC, date, datetime, time

from sqlalchemy.orm import Session

from app.models import (
    Department,
    Event,
    Idea,
    Person,
    Pin,
    RecurrenceRule,
    RecurringOccurrence,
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


def make_pin(
    db: Session,
    *,
    task: Task | None = None,
    step: Step | None = None,
    on: date = date(2026, 12, 10),
    position: int = 0,
) -> Pin:
    pin = Pin(
        date=on,
        task_id=task.id if task else None,
        step_id=step.id if step else None,
        position=position,
    )
    db.add(pin)
    db.flush()
    return pin


def make_event(
    db: Session,
    space: Space | None,
    title: str = "Club meeting",
    *,
    on: date = date(2026, 12, 12),
    start: time = time(14, 0),
    **fields,
) -> Event:
    event = Event(
        title=title,
        date=on,
        start_time=start,
        space_id=space.id if space else None,
        **fields,
    )
    db.add(event)
    db.flush()
    return event


def make_person(
    db: Session,
    full_name: str = "Alex Example",
    *,
    spaces: tuple[Space, ...] = (),
    birthday: tuple[int, int] | tuple[int, int, int] | None = None,
    **fields,
) -> Person:
    if birthday is not None:
        fields["birth_day"], fields["birth_month"] = birthday[0], birthday[1]
        if len(birthday) == 3:
            fields["birth_year"] = birthday[2]
    person = Person(full_name=full_name, **fields)
    db.add(person)
    db.flush()
    for space in spaces:
        db.execute(
            person_spaces.insert().values(person_id=person.id, space_id=space.id)
        )
    db.flush()
    return person


def make_recurring(
    db: Session,
    space: Space,
    title: str = "AZ-104 study",
    *,
    frequency: str = "daily",
    weekdays: list[int] | None = None,
    month_day: int | None = None,
    start_date: date | None = None,
    end_date: date | None = None,
) -> Task:
    task = make_task(db, space, title, is_recurring=True)
    db.add(
        RecurrenceRule(
            task_id=task.id,
            frequency=frequency,
            weekdays=weekdays or [],
            month_day=month_day,
            start_date=start_date,
            end_date=end_date,
        )
    )
    db.flush()
    return task


def make_occurrence(db: Session, task: Task, on: date, done: bool = True):
    occurrence = RecurringOccurrence(
        task_id=task.id,
        date=on,
        done=done,
        completed_at=datetime(2026, 12, 1, tzinfo=UTC) if done else None,
    )
    db.add(occurrence)
    db.flush()
    return occurrence
