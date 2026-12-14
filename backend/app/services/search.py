"""Global search for the command palette (PROPOSAL §3: GET /api/search).

A row matches when the query is a substring (ILIKE, wildcards escaped) or a close
fuzzy match by pg_trgm's strict_word_similarity, which tolerates typos
("partnrship") within one word. Plain word_similarity also matched letters
spread across words ("chassis" found "the thesis chapter").
Each group is ranked best match first and capped. Archived spaces and their
items are included, with an ``archived`` flag (decision 16).
"""

from sqlalchemy import ColumnElement, String, case, func, literal, or_, select
from sqlalchemy.orm import Session, selectinload

from app.models import Event, Idea, Person, PersonJob, Space, Step, Task

# strict_word_similarity threshold: 0.4 keeps one-letter typos in short words
# ("samra" for Samira scores 0.44) and drops cross-word noise ("chassis" vs
# "the thesis chapter" scores 0.28).
FUZZY_THRESHOLD = 0.4


def like_pattern(q: str) -> str:
    """``%q%`` with LIKE wildcards in q matched literally (escape char ``\\``)."""
    escaped = q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"


def _score(q: str, *columns) -> ColumnElement[float]:
    """1.0 for a whole-value match, else the best fuzzy/substring score."""
    needle = literal(q, String)
    parts = []
    for column in columns:
        text = func.coalesce(column, "")
        parts.append(
            case(
                (func.lower(text) == func.lower(needle), 2.0),
                (
                    text.ilike(like_pattern(q), escape="\\"),
                    1.0 + func.similarity(needle, text),
                ),
                else_=func.strict_word_similarity(needle, text),
            )
        )
    return func.greatest(*parts) if len(parts) > 1 else parts[0]


def _matches(q: str, *columns) -> ColumnElement[bool]:
    needle = literal(q, String)
    return or_(
        *[
            or_(
                column.ilike(like_pattern(q), escape="\\"),
                func.strict_word_similarity(needle, column) >= FUZZY_THRESHOLD,
            )
            for column in columns
        ]
    )


def _tasks(db: Session, q: str, limit: int) -> list[dict]:
    step_hit = select(Step.task_id).where(_matches(q, Step.title)).scalar_subquery()
    score = _score(q, Task.title, Task.description)
    query = (
        select(Task, Space.name, Space.archived_at, score.label("score"))
        .join(Space, Space.id == Task.space_id)
        .where(or_(_matches(q, Task.title, Task.description), Task.id.in_(step_hit)))
        .order_by(score.desc(), Task.title)
        .limit(limit)
    )
    return [
        {
            "id": task.id,
            "title": task.title,
            "subtitle": space_name,
            "space_id": task.space_id,
            "archived": archived_at is not None,
        }
        for task, space_name, archived_at, _ in db.execute(query)
    ]


def _spaces(db: Session, q: str, limit: int) -> list[dict]:
    score = _score(q, Space.name)
    query = (
        select(Space)
        .where(_matches(q, Space.name))
        .order_by(score.desc(), Space.name)
        .limit(limit)
    )
    return [
        {
            "id": space.id,
            "title": space.name,
            "subtitle": None,
            "space_id": space.id,
            "archived": space.archived_at is not None,
        }
        for space in db.scalars(query)
    ]


def _people(db: Session, q: str, limit: int) -> list[dict]:
    """By name or nickname, and (decision 34) by a job's company or role.
    Name matches rank first (best first); job-only matches follow, by name,
    with the matching job as subtitle so it is clear why they were found."""
    name_match = _matches(q, Person.full_name, Person.nickname)
    score = case((name_match, _score(q, Person.full_name, Person.nickname)), else_=0.0)
    by_job = select(PersonJob.person_id).where(
        _matches(q, PersonJob.company, PersonJob.role)
    )
    query = (
        select(Person)
        .options(selectinload(Person.jobs))
        .where(or_(name_match, Person.id.in_(by_job)))
        .order_by(score.desc(), Person.full_name)
        .limit(limit)
    )
    return [
        {
            "id": person.id,
            "title": person.full_name,
            "subtitle": _person_subtitle(person, q),
            "space_id": None,
            "archived": False,
        }
        for person in db.scalars(query)
    ]


def _person_subtitle(person: Person, q: str) -> str | None:
    """The nickname, unless only a job matched: then that job ("Role · Company")."""
    needle = q.casefold()
    names = (person.full_name or "", person.nickname or "")
    if any(needle in name.casefold() for name in names) or not person.jobs:
        return person.nickname
    jobs = sorted(person.jobs, key=lambda j: (not j.is_current, j.position))
    hit = next(
        (j for j in jobs if needle in f"{j.company} {j.role or ''}".casefold()),
        jobs[0],
    )
    return " · ".join(part for part in (hit.role, hit.company) if part)


def _ideas(db: Session, q: str, limit: int) -> list[dict]:
    score = _score(q, Idea.text)
    query = (
        select(Idea, Space.archived_at)
        .outerjoin(Space, Space.id == Idea.space_id)
        .where(_matches(q, Idea.text))
        .order_by(score.desc(), Idea.created_at.desc())
        .limit(limit)
    )
    return [
        {
            "id": idea.id,
            "title": idea.text.splitlines()[0] if idea.text else idea.text,
            "subtitle": idea.status,
            "space_id": idea.space_id,
            "archived": archived_at is not None,
        }
        for idea, archived_at in db.execute(query)
    ]


def _events(db: Session, q: str, limit: int) -> list[dict]:
    score = _score(q, Event.title, Event.location, Event.notes)
    query = (
        select(Event, Space.archived_at)
        .outerjoin(Space, Space.id == Event.space_id)
        .where(_matches(q, Event.title, Event.location, Event.notes))
        .order_by(score.desc(), Event.date.desc())
        .limit(limit)
    )
    return [
        {
            "id": event.id,
            "title": event.title,
            "subtitle": event.date.isoformat(),
            "space_id": event.space_id,
            "archived": archived_at is not None,
        }
        for event, archived_at in db.execute(query)
    ]


def search(db: Session, q: str, limit: int = 5) -> dict:
    q = q.strip()
    return {
        "tasks": _tasks(db, q, limit),
        "spaces": _spaces(db, q, limit),
        "people": _people(db, q, limit),
        "ideas": _ideas(db, q, limit),
        "events": _events(db, q, limit),
    }
