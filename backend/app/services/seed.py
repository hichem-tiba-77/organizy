"""First-run data (SPEC "Seed data"), split in two (decision 3):

- ``seed_base``: the real spaces, departments and starter tasks. Runs once, only
  on an empty database (no spaces yet), in one transaction.
- ``seed_demo``: 3 FAKE people for development. Runs only when SEED_DEMO=true
  (checked by the CLI) and only when there are no people yet, so it can never
  mix fake contacts into a real People book.

Fake data only: example.com emails and 555-01xx phone numbers, a range
reserved for fiction in the North American numbering plan.
"""

from datetime import date, timedelta

from sqlalchemy import exists, select
from sqlalchemy.orm import Session

from app.core.clock import Clock
from app.models import Department, Person, RecurrenceRule, Space, Step, Task
from app.services import people as people_service

NUDGE_AFTER_DAYS = 3  # decision 7: the seeded waiting tasks nudge 3 days later

# (name, color token, icon, departments)
BASE_SPACES = [
    ("Horizon", "indigo", "🚀", []),
    ("Yacine Academy", "pink", "🎓", ["Instagram", "Club"]),
    ("Studies", "teal", "📚", ["AZ-104", "TPs"]),
    ("Career", "violet", "💼", []),
]

ENGLISH_COFFEE_STEPS = [
    ("Authorization", 3),  # Large
    ("Room booking", 2),  # Medium
    ("Poster", 1),  # Small
    ("Announcement", 1),
    ("Recap post", 1),
]


def seed_base(db: Session, clock: Clock) -> bool:
    """Create the base data. Returns False (and changes nothing) if the
    database already has spaces."""
    if db.scalar(select(exists().where(Space.id.is_not(None)))):
        return False

    spaces: dict[str, Space] = {}
    departments: dict[str, Department] = {}
    for position, (name, color, icon, department_names) in enumerate(BASE_SPACES):
        space = Space(name=name, color=color, icon=icon, position=position)
        db.add(space)
        db.flush()
        spaces[name] = space
        for dep_position, dep_name in enumerate(department_names):
            department = Department(
                space_id=space.id, name=dep_name, position=dep_position
            )
            db.add(department)
            departments[dep_name] = department
    db.flush()

    horizon = spaces["Horizon"]
    coffee = Task(
        space_id=horizon.id,
        title="English Coffee",
        due_date=date(2026, 12, 3),
        position=0,
    )
    coffee.steps = [
        Step(title=title, weight=weight, position=position)
        for position, (title, weight) in enumerate(ENGLISH_COFFEE_STEPS)
    ]
    nudge = clock.today() + timedelta(days=NUDGE_AFTER_DAYS)
    db.add_all(
        [
            coffee,
            Task(
                space_id=horizon.id,
                title="LabLabee partnership",
                description="Proposal sent",
                status="waiting",
                waiting_on_text="LabLabee",
                nudge_on=nudge,
                position=1,
            ),
            Task(
                space_id=horizon.id,
                title="Metwork partnership",
                description="WhatsApp message sent",
                status="waiting",
                waiting_on_text="Metwork",
                nudge_on=nudge,
                position=2,
            ),
        ]
    )

    study = Task(
        space_id=spaces["Studies"].id,
        department_id=departments["AZ-104"].id,
        title="AZ-104 study",
        is_recurring=True,
        position=0,
    )
    db.add(study)
    db.flush()
    db.add(RecurrenceRule(task_id=study.id, frequency="daily", weekdays=[]))
    db.commit()
    return True


def _demo_people(db: Session, today: date) -> list[dict]:
    space_ids = {
        space.name: space.id
        for space in db.scalars(select(Space).where(Space.archived_at.is_(None)))
    }
    soon = today + timedelta(days=3)  # shows in Home's "Upcoming birthdays"

    def spaces(*names: str) -> list:
        return [space_ids[name] for name in names if name in space_ids]

    return [
        {
            "full_name": "Nadia Example",
            "nickname": "Nana",
            "birthday": {"day": soon.day, "month": soon.month, "year": 2003},
            "notes": "Fake demo person: club member, handles the posters.",
            "contacts": [
                {"kind": "email", "label": "personal", "value": "nadia@example.com"},
                {"kind": "phone", "label": "personal", "value": "+1 202 555 0101"},
                {"kind": "instagram", "value": "@nadia.example"},
            ],
            "family": [
                {"name": "Omar Example", "relation": "brother"},
                {"name": "Ines Example", "relation": "cousin", "note": "father's side"},
            ],
            "jobs": [
                {
                    "company": "Example Print Shop",
                    "role": "Designer",
                    "is_current": True,
                },
            ],
            "tags": [
                {"kind": "hobby", "value": "Chess"},
                {"kind": "like", "value": "Couscous"},
                {"kind": "dislike", "value": "Olives"},
            ],
            "custom_fields": [{"label": "Study year", "value": "3rd"}],
            "space_ids": spaces("Horizon"),
            "log": {
                "kind": "meeting",
                "text": "Talked about the English Coffee poster",
                "details": "Two colour options; she sends the final draft on Sunday.",
            },
        },
        {
            "full_name": "Karim Sample",
            "birthday": {"day": 14, "month": 3},
            "notes": "Fake demo person: Yacine Academy contact.",
            "contacts": [
                {"kind": "email", "label": "work", "value": "karim@example.com"},
                {"kind": "phone", "label": "work", "value": "+1 202 555 0102"},
                {"kind": "instagram", "value": "karim.sample"},
                {"kind": "linkedin", "value": "karim-sample"},
            ],
            "family": [
                {"name": "Salma Sample", "relation": "spouse"},
                {"name": "Yanis Sample", "relation": "child"},
            ],
            "tags": [
                {"kind": "hobby", "value": "Photography"},
                {"kind": "like", "value": "Coffee"},
            ],
            "jobs": [
                {
                    "company": "Sample Media",
                    "role": "Content lead",
                    "start_year": 2024,
                    "is_current": True,
                },
                {
                    "company": "Demo Agency",
                    "role": "Video editor",
                    "start_year": 2021,
                    "end_year": 2024,
                },
            ],
            "custom_fields": [{"label": "Languages", "value": "Arabic, French"}],
            "space_ids": spaces("Yacine Academy"),
            "log": {"kind": "call", "text": "Planned the next Instagram series"},
        },
        {
            "full_name": "Lina Demo",
            "birthday": {"day": 29, "month": 2, "year": 2004},
            "notes": "Fake demo person: a personal friend.",
            "contacts": [
                {"kind": "email", "value": "lina@example.com"},
                {"kind": "phone", "value": "+1 202 555 0103"},
            ],
            "family": [
                {"name": "Rania Demo", "relation": "mother"},
                {"name": "Sami Demo", "relation": "father"},
                {"name": "Maya Demo", "relation": "best_friend"},
            ],
            "tags": [
                {"kind": "hobby", "value": "Reading"},
                {"kind": "dislike", "value": "Spicy food"},
            ],
            "custom_fields": [{"label": "City", "value": "Algiers"}],
            "space_ids": [],
            "log": {"kind": "message", "text": "Coffee after the exams"},
        },
    ]


def seed_demo(db: Session, clock: Clock) -> bool:
    """Add the 3 fake people. Returns False (and changes nothing) if there are
    people already."""
    if db.scalar(select(exists().where(Person.id.is_not(None)))):
        return False
    today = clock.today()
    for days_ago, data in enumerate(_demo_people(db, today), start=2):
        log = data.pop("log")
        person = people_service.create_person(db, data, clock)
        people_service.add_log(
            db,
            clock,
            person.id,
            today - timedelta(days=days_ago * 5),
            log["text"],
            kind=log["kind"],
            details=log.get("details"),
        )
    return True
