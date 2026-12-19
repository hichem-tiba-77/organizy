"""The Today page for one day, and per-day counts for the date chips.

Order on Today (decision 13): events by time, birthdays, the Routine group
(recurring occurrences), then the pinned list. GET requests never write.
Archived spaces' routine and suggestions are hidden; pins into them still show
(decision 16).
"""

from collections import defaultdict
from datetime import date, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.core.clock import Clock
from app.models import Event, Person, Pin, RecurringOccurrence, Space, Task
from app.services import pins as pin_service
from app.services.birthdays import birthday_in_year
from app.services.recurrence import Rule, occurs_on


def events_between(db: Session, start: date, end: date) -> list[Event]:
    query = (
        select(Event)
        .options(selectinload(Event.people))
        .where(Event.date >= start, Event.date <= end)
        .order_by(Event.date, Event.start_time, Event.title)
    )
    return list(db.scalars(query))


def _people_with_birthdays(db: Session) -> list[Person]:
    query = (
        select(Person).where(Person.birth_day.is_not(None)).order_by(Person.full_name)
    )
    return list(db.scalars(query))


def birthdays_on(db: Session, day: date) -> list[dict]:
    return [
        {
            "person_id": person.id,
            "full_name": person.full_name,
            "nickname": person.nickname,
            "date": day,
            "age": day.year - person.birth_year if person.birth_year else None,
        }
        for person in _people_with_birthdays(db)
        if birthday_in_year(person.birth_day, person.birth_month, day.year) == day
    ]


def _active_templates(db: Session) -> list[Task]:
    query = (
        select(Task)
        .join(Space, Space.id == Task.space_id)
        .options(selectinload(Task.recurrence_rule))
        .where(Task.is_recurring, Space.archived_at.is_(None))
        .order_by(Space.position, Task.position, Task.title)
    )
    return [task for task in db.scalars(query) if task.recurrence_rule is not None]


def _done_occurrences(db: Session, start: date, end: date) -> set[tuple]:
    query = select(RecurringOccurrence.task_id, RecurringOccurrence.date).where(
        RecurringOccurrence.done,
        RecurringOccurrence.date >= start,
        RecurringOccurrence.date <= end,
    )
    return {(row.task_id, row.date) for row in db.execute(query)}


def routine_between(db: Session, start: date, end: date) -> dict[date, list[dict]]:
    templates = [
        (task, Rule.of(task.recurrence_rule)) for task in _active_templates(db)
    ]
    done = _done_occurrences(db, start, end)
    by_day: dict[date, list[dict]] = defaultdict(list)
    day = start
    while day <= end:
        for task, rule in templates:
            if occurs_on(rule, day):
                by_day[day].append(
                    {
                        "task_id": task.id,
                        "title": task.title,
                        "space_id": task.space_id,
                        "date": day,
                        "done": (task.id, day) in done,
                    }
                )
        day += timedelta(days=1)
    return by_day


def suggestions_on(db: Session, day: date) -> list[Task]:
    """Tasks due that day, not done, not pinned that day (decision 14)."""
    pinned = select(Pin.task_id).where(Pin.date == day, Pin.task_id.is_not(None))
    query = (
        select(Task)
        .join(Space, Space.id == Task.space_id)
        .options(
            selectinload(Task.steps),
            selectinload(Task.recurrence_rule),
            selectinload(Task.people),
        )
        .where(
            Task.due_date == day,
            Task.status != "done",
            Task.is_recurring.is_(False),
            Space.archived_at.is_(None),
            Task.id.not_in(pinned),
        )
        .order_by(Space.position, Task.position, Task.created_at)
    )
    return list(db.scalars(query))


PLAN_GROUPS = ("overdue", "due", "soon", "waiting", "important", "in_progress", "other")
SOON_DAYS = 3  # "soon" reaches 3 days past the planned day
OTHER_LIMIT = 30


def _plan_group(task: Task, today: date, day: date) -> str:
    """The first group that fits (decision 37): each task is listed once."""
    due = task.due_date
    if due is not None and due < today:
        return "overdue"
    if due == day:
        return "due"
    # Soon: due within 3 days after the planned day, or before it but not late
    # yet (planning tomorrow, a task due today).
    if due is not None and today <= due <= day + timedelta(days=SOON_DAYS):
        return "soon"
    if task.status == "waiting" and task.nudge_on is not None and task.nudge_on <= day:
        return "waiting"
    if task.priority == "high":
        return "important"
    if task.status == "in_progress":
        return "in_progress"
    return "other"


def plan(db: Session, clock: Clock, day: date) -> dict[str, list[Task]]:
    """Open tasks worth pinning to `day`, grouped (decision 37). Skips done,
    recurring, archived-space tasks and those already pinned that day.
    "Overdue" is relative to the real today, not the planned day."""
    pinned = select(Pin.task_id).where(Pin.date == day, Pin.task_id.is_not(None))
    query = (
        select(Task)
        .join(Space, Space.id == Task.space_id)
        .options(
            selectinload(Task.steps),
            selectinload(Task.recurrence_rule),
            selectinload(Task.people),
        )
        .where(
            Task.status != "done",
            Task.is_recurring.is_(False),
            Space.archived_at.is_(None),
            Task.id.not_in(pinned),
        )
        .order_by(
            Task.due_date.asc().nulls_last(),
            Space.position,
            Task.position,
            Task.created_at,
        )
    )
    today = clock.today()
    groups: dict[str, list[Task]] = {name: [] for name in PLAN_GROUPS}
    for task in db.scalars(query):
        groups[_plan_group(task, today, day)].append(task)
    groups["other"] = groups["other"][:OTHER_LIMIT]
    return groups


def agenda(db: Session, clock: Clock, day: date) -> dict:
    previous = day - timedelta(days=1)
    return {
        "date": day,
        "is_today": day == clock.today(),
        "events": events_between(db, day, day),
        "birthdays": birthdays_on(db, day),
        "routine": routine_between(db, day, day).get(day, []),
        "pins": pin_service.pins_on(db, day),
        "suggestions": suggestions_on(db, day),
        "previous_day_unfinished": sum(
            1
            for pin in pin_service.pins_on(db, previous)
            if not pin_service.is_done(pin)
        ),
    }


def overview(db: Session, start: date, days: int) -> list[dict]:
    end = start + timedelta(days=days - 1)
    events = defaultdict(int)
    for event in events_between(db, start, end):
        events[event.date] += 1
    routine = routine_between(db, start, end)
    pins = defaultdict(list)
    query = pin_service.pin_query().where(Pin.date >= start, Pin.date <= end)
    for pin in db.scalars(query):
        pins[pin.date].append(pin_service.is_done(pin))
    people = _people_with_birthdays(db)
    # Open tasks due each day (same rules as suggestions_on, pinned or not):
    # the day chips show a dot for them.
    due_query = (
        select(Task.due_date, func.count())
        .join(Space, Space.id == Task.space_id)
        .where(
            Task.due_date >= start,
            Task.due_date <= end,
            Task.status != "done",
            Task.is_recurring.is_(False),
            Space.archived_at.is_(None),
        )
        .group_by(Task.due_date)
    )
    due = dict(db.execute(due_query).tuples().all())

    result = []
    for offset in range(days):
        day = start + timedelta(days=offset)
        result.append(
            {
                "date": day,
                "events": events[day],
                "birthdays": sum(
                    1
                    for p in people
                    if birthday_in_year(p.birth_day, p.birth_month, day.year) == day
                ),
                "routine": len(routine.get(day, [])),
                "routine_done": sum(1 for r in routine.get(day, []) if r["done"]),
                "pins": len(pins[day]),
                "pins_done": sum(pins[day]),
                "due": due.get(day, 0),
            }
        )
    return result
