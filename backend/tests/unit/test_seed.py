"""Seed (SPEC "Seed data"; decision 3: base and demo are separate, each runs once).

FakeClock today: 2026-12-10. Demo people are fake (example.com).
"""

from datetime import date

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import cli
from app.models import (
    ContactLog,
    Department,
    Person,
    PersonContact,
    RecurrenceRule,
    Space,
    Task,
)
from app.services import seed
from app.services.birthdays import upcoming_birthday
from tests.factories import make_person, make_space


def _count(db: Session, model) -> int:
    return db.scalar(select(func.count()).select_from(model))


# --- seed base -----------------------------------------------------------------


def test_base_creates_the_spec_spaces_and_departments(db_session, clock):
    assert seed.seed_base(db_session, clock) is True

    spaces = list(db_session.scalars(select(Space).order_by(Space.position)))
    assert [s.name for s in spaces] == [
        "Horizon",
        "Yacine Academy",
        "Studies",
        "Career",
    ]
    assert len({s.color for s in spaces}) == 4  # each space its own color
    departments = {
        s.name: [
            d.name
            for d in db_session.scalars(
                select(Department)
                .where(Department.space_id == s.id)
                .order_by(Department.position)
            )
        ]
        for s in spaces
    }
    assert departments == {
        "Horizon": [],
        "Yacine Academy": ["Instagram", "Club"],
        "Studies": ["AZ-104", "TPs"],
        "Career": [],
    }


def test_base_creates_the_horizon_tasks(db_session, clock):
    seed.seed_base(db_session, clock)
    horizon = db_session.scalar(select(Space).where(Space.name == "Horizon"))
    tasks = {
        t.title: t
        for t in db_session.scalars(select(Task).where(Task.space_id == horizon.id))
    }

    coffee = tasks["English Coffee"]
    assert coffee.due_date == date(2026, 12, 3)
    assert [(s.title, s.weight) for s in coffee.steps] == [
        ("Authorization", 3),
        ("Room booking", 2),
        ("Poster", 1),
        ("Announcement", 1),
        ("Recap post", 1),
    ]
    assert coffee.progress == 0

    for title, who, note in [
        ("LabLabee partnership", "LabLabee", "Proposal sent"),
        ("Metwork partnership", "Metwork", "WhatsApp message sent"),
    ]:
        task = tasks[title]
        assert task.status == "waiting"
        assert task.waiting_on_text == who
        assert task.nudge_on == date(2026, 12, 13)  # seed date + 3 days (decision 7)
        assert task.description == note


def test_base_creates_the_daily_az104_study(db_session, clock):
    seed.seed_base(db_session, clock)
    task = db_session.scalar(select(Task).where(Task.title == "AZ-104 study"))

    assert task.is_recurring is True
    assert task.due_date is None
    rule = db_session.get(RecurrenceRule, task.id)
    assert rule.frequency == "daily"
    department = db_session.get(Department, task.department_id)
    assert department.name == "AZ-104"


def test_base_runs_only_once(db_session, clock):
    assert seed.seed_base(db_session, clock) is True
    assert seed.seed_base(db_session, clock) is False
    assert _count(db_session, Space) == 4


def test_base_skips_a_database_that_has_data(db_session, clock):
    make_space(db_session, "My own space")
    assert seed.seed_base(db_session, clock) is False
    assert _count(db_session, Task) == 0


# --- seed demo -------------------------------------------------------------------


def test_demo_adds_three_fake_people(db_session, clock):
    seed.seed_base(db_session, clock)
    assert seed.seed_demo(db_session, clock) is True

    people = list(db_session.scalars(select(Person).order_by(Person.full_name)))
    assert len(people) == 3
    emails = db_session.scalars(
        select(PersonContact.value).where(PersonContact.kind == "email")
    ).all()
    assert emails and all(e.endswith("@example.com") for e in emails)
    for person in people:
        assert person.family, person.full_name
        assert person.tags, person.full_name
        assert person.custom_fields, person.full_name
        assert person.notes, person.full_name
        assert person.contact_logs[0].kind != "other", person.full_name
    assert _count(db_session, ContactLog) >= 3
    # At least one is linked to a space, at least one is "Personal".
    assert any(p.spaces for p in people) and any(not p.spaces for p in people)


def test_demo_has_a_birthday_in_the_next_seven_days(db_session, clock):
    seed.seed_demo(db_session, clock)
    upcoming = [
        p
        for p in db_session.scalars(select(Person))
        if p.birth_day
        and upcoming_birthday(
            p.birth_day, p.birth_month, p.birth_year, today=clock.today(), days=7
        )
    ]
    assert upcoming


def test_demo_runs_only_once_and_never_over_real_people(db_session, clock):
    assert seed.seed_demo(db_session, clock) is True
    assert seed.seed_demo(db_session, clock) is False
    assert _count(db_session, Person) == 3


def test_demo_skips_when_people_exist(db_session, clock):
    make_person(db_session, "Someone Example")
    assert seed.seed_demo(db_session, clock) is False
    assert _count(db_session, Person) == 1


# --- CLI ---------------------------------------------------------------------------


def test_cli_demo_is_refused_without_seed_demo(monkeypatch, capsys, settings):
    settings.seed_demo = False
    monkeypatch.setattr(cli, "get_settings", lambda: settings)

    def no_db():
        raise AssertionError("the database must not be touched")

    monkeypatch.setattr(cli, "get_sessionmaker", no_db)

    assert cli.main(["seed", "demo"]) == 0
    assert "SEED_DEMO" in capsys.readouterr().out


def test_cli_seed_runs_with_a_session(monkeypatch, capsys, db_session, settings):
    settings.seed_demo = True
    monkeypatch.setattr(cli, "get_settings", lambda: settings)
    monkeypatch.setattr(cli, "get_sessionmaker", lambda: lambda: db_session)
    monkeypatch.setattr(db_session, "close", lambda: None)

    assert cli.main(["seed", "base"]) == 0
    assert "seeded" in capsys.readouterr().out.lower()
    assert cli.main(["seed", "base"]) == 0
    assert "skipped" in capsys.readouterr().out.lower()
    assert cli.main(["seed", "demo"]) == 0
    assert _count(db_session, Person) == 3
