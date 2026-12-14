"""Home dashboard: everything Home needs in one request (PROPOSAL §3).

- Overdue / Today / This week hold open tasks and open steps with due dates
  (decision 18). "This week" is tomorrow through the last day of the current week
  (decision 19, WEEK_START), so nothing appears twice.
- Waiting: is_late when the nudge date has passed (before today).
- Upcoming birthdays: today through today+7, with the age they turn (decision 20).
- Space average progress counts done tasks as 100, recurring templates excluded
  (decision 21). Done tasks are only counted in SQL, never loaded: they pile up
  forever and Home is read on every app start (review B9).
- Archived spaces are hidden (decision 16), except that Today's pins still show.
- The space filter narrows tasks, events and pins; birthdays stay global.
"""

import uuid
from datetime import date, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.core.clock import Clock
from app.models import Person, Pin, Space, Task
from app.services import agenda as agenda_service
from app.services import pins as pin_service
from app.services.birthdays import upcoming_birthday
from app.services.errors import NotFoundError
from app.services.progress import display_progress

BIRTHDAY_DAYS = 7
_PRIORITY_RANK = {"high": 0, "medium": 1, "low": 2}


def week_end(today: date, week_start_iso: int) -> date:
    """Last day of the week containing ``today`` (ISO weekdays, Monday = 1)."""
    days_into_week = (today.isoweekday() - week_start_iso) % 7
    return today + timedelta(days=6 - days_into_week)


def _in_view(query, space_id: uuid.UUID | None):
    """Non-recurring tasks in visible spaces (or in the one asked for)."""
    query = query.join(Space, Space.id == Task.space_id).where(
        Task.is_recurring.is_(False)
    )
    if space_id is not None:
        return query.where(Task.space_id == space_id)
    return query.where(Space.archived_at.is_(None))


def _open_tasks(space_id: uuid.UUID | None):
    return _in_view(
        select(Task).options(
            selectinload(Task.steps),
            selectinload(Task.recurrence_rule),
            selectinload(Task.people),
        ),
        space_id,
    ).where(Task.status != "done")


def _done_counts(db: Session, space_id: uuid.UUID | None) -> dict[uuid.UUID, int]:
    query = _in_view(select(Task.space_id, func.count()), space_id)
    query = query.where(Task.status == "done").group_by(Task.space_id)
    return {space: count for space, count in db.execute(query)}


def _due_items(tasks: list[Task], start: date | None, end: date) -> list[dict]:
    """Open tasks and open steps due in [start, end] (start None = no lower bound)."""

    def in_range(day: date | None) -> bool:
        return day is not None and (start is None or day >= start) and day <= end

    items = []
    for task in tasks:
        if task.status == "done":
            continue
        common = {
            "task_id": task.id,
            "space_id": task.space_id,
            "priority": task.priority,
            "status": task.status,
            "progress": display_progress(task.status, task.progress),
        }
        if in_range(task.due_date):
            items.append(
                common
                | {
                    "kind": "task",
                    "step_id": None,
                    "title": task.title,
                    "task_title": None,
                    "due_date": task.due_date,
                }
            )
        for step in task.steps:
            if not step.done and in_range(step.due_date):
                items.append(
                    common
                    | {
                        "kind": "step",
                        "step_id": step.id,
                        "title": step.title,
                        "task_title": task.title,
                        "due_date": step.due_date,
                    }
                )
    items.sort(
        key=lambda i: (i["due_date"], _PRIORITY_RANK[i["priority"]], i["title"].lower())
    )
    return items


def _waiting(db: Session, tasks: list[Task], today: date) -> list[dict]:
    waiting = [t for t in tasks if t.status == "waiting"]
    person_ids = {t.waiting_on_person_id for t in waiting if t.waiting_on_person_id}
    names = {}
    if person_ids:
        rows = db.execute(
            select(Person.id, Person.full_name).where(Person.id.in_(person_ids))
        )
        names = {row.id: row.full_name for row in rows}
    items = [
        {
            "task_id": task.id,
            "title": task.title,
            "space_id": task.space_id,
            "waiting_on_person_id": task.waiting_on_person_id,
            "waiting_on_name": names.get(task.waiting_on_person_id)
            or task.waiting_on_text,
            "nudge_on": task.nudge_on,
            "is_late": task.nudge_on is not None and task.nudge_on < today,
        }
        for task in waiting
    ]
    # Late first, then by nudge date (none last), then title.
    items.sort(
        key=lambda i: (
            not i["is_late"],
            i["nudge_on"] is None,
            i["nudge_on"] or date.max,
            i["title"].lower(),
        )
    )
    return items


def _birthdays(db: Session, today: date) -> list[dict]:
    query = select(Person).where(Person.birth_day.is_not(None))
    result = []
    for person in db.scalars(query):
        found = upcoming_birthday(
            person.birth_day,
            person.birth_month,
            person.birth_year,
            today=today,
            days=BIRTHDAY_DAYS,
        )
        if found is None:
            continue
        on, age = found
        result.append(
            {
                "person_id": person.id,
                "full_name": person.full_name,
                "nickname": person.nickname,
                "photo_url": (
                    f"/api/people/{person.id}/photo" if person.photo_key else None
                ),
                "date": on,
                "age": age,
                "days_until": (on - today).days,
            }
        )
    result.sort(key=lambda b: (b["date"], b["full_name"].lower()))
    return result


def _space_summaries(
    db: Session, open_tasks: list[Task], space_id: uuid.UUID | None
) -> list[dict]:
    query = select(Space).order_by(Space.position, Space.name)
    if space_id is not None:
        query = query.where(Space.id == space_id)
    else:
        query = query.where(Space.archived_at.is_(None))
    by_space: dict[uuid.UUID, list[Task]] = {}
    for task in open_tasks:
        by_space.setdefault(task.space_id, []).append(task)
    done = _done_counts(db, space_id)

    summaries = []
    for space in db.scalars(query):
        own = by_space.get(space.id, [])
        done_here = done.get(space.id, 0)
        total = len(own) + done_here
        # Done counts as 100 (display_progress); round half up, in integers.
        points = sum(display_progress(t.status, t.progress) for t in own)
        points += 100 * done_here
        average = (2 * points + total) // (2 * total) if total else None
        summaries.append(
            {
                "id": space.id,
                "name": space.name,
                "color": space.color,
                "icon": space.icon,
                "open_tasks": len(own),
                "total_tasks": total,
                "average_progress": average,
            }
        )
    return summaries


def _today_preview(db: Session, today: date, space_id: uuid.UUID | None) -> dict:
    events = agenda_service.events_between(db, today, today)
    routine = agenda_service.routine_between(db, today, today).get(today, [])
    pins = pin_service.pins_on(db, today)
    if space_id is not None:
        events = [e for e in events if e.space_id == space_id]
        routine = [r for r in routine if r["space_id"] == space_id]
        pins = [p for p in pins if _pin_space(p) == space_id]
    return {"events": events, "pins": pins, "routine": routine}


def _pin_space(pin: Pin) -> uuid.UUID:
    task = pin.step.task if pin.step is not None else pin.task
    return task.space_id


def dashboard(
    db: Session, clock: Clock, week_start_iso: int, space_id: uuid.UUID | None = None
) -> dict:
    if space_id is not None and db.get(Space, space_id) is None:
        raise NotFoundError("Space not found")
    today = clock.today()
    end_of_week = week_end(today, week_start_iso)
    tasks = list(db.scalars(_open_tasks(space_id)))

    overdue = _due_items(tasks, None, today - timedelta(days=1))
    due_today = _due_items(tasks, today, today)
    this_week = _due_items(tasks, today + timedelta(days=1), end_of_week)
    waiting = _waiting(db, tasks, today)
    active = [t for t in tasks if t.status == "in_progress"]
    active.sort(key=lambda t: (t.due_date or date.max, -t.progress, t.title.lower()))
    # High priority with no date: nothing else on Home would surface them
    # (in progress → Active, waiting → Waiting, dated → the date sections).
    important = [
        t
        for t in tasks
        if t.priority == "high" and t.due_date is None and t.status == "todo"
    ]
    important.sort(key=lambda t: (t.created_at, t.title.lower()))

    return {
        "today": today,
        "week_end": end_of_week,
        "focus": {
            "overdue": len(overdue),
            "today": len(due_today),
            "waiting_late": sum(1 for w in waiting if w["is_late"]),
        },
        "overdue": overdue,
        "due_today": due_today,
        "this_week": this_week,
        "waiting": waiting,
        "active": active,
        "important": important,
        "birthdays": _birthdays(db, today),
        "spaces": _space_summaries(db, tasks, space_id),
        "today_preview": _today_preview(db, today, space_id),
    }
