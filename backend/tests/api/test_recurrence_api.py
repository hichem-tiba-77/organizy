"""Recurring tasks: set/clear a rule, check occurrences (written only on check)."""

import uuid
from datetime import date

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import RecurrenceRule, RecurringOccurrence
from tests.factories import (
    make_occurrence,
    make_recurring,
    make_space,
    make_step,
    make_task,
)


def _put_rule(client: TestClient, task, **rule):
    return client.put(f"/api/tasks/{task.id}/recurrence", json=rule)


def test_make_a_task_recurring_daily(logged_in: TestClient, db_session):
    space = make_space(db_session)
    task = make_task(db_session, space, "AZ-104 study", due_date=date(2026, 12, 20))

    response = _put_rule(logged_in, task, frequency="daily")

    assert response.status_code == 200
    body = response.json()
    assert body["is_recurring"] is True
    assert body["due_date"] is None  # a template has no due date
    assert body["recurrence"] == {
        "frequency": "daily",
        "weekdays": [],
        "month_day": None,
        "start_date": None,
        "end_date": None,
    }


def test_weekly_and_monthly_rules(logged_in: TestClient, db_session):
    space = make_space(db_session)
    task = make_task(db_session, space, "Instagram post")

    weekly = _put_rule(logged_in, task, frequency="weekly", weekdays=[5, 1, 3]).json()
    assert weekly["recurrence"]["weekdays"] == [1, 3, 5]  # sorted

    monthly = _put_rule(
        logged_in,
        task,
        frequency="monthly",
        month_day=31,
        start_date="2026-12-01",
        end_date="2027-06-30",
    ).json()
    assert monthly["recurrence"]["frequency"] == "monthly"
    assert monthly["recurrence"]["month_day"] == 31
    assert monthly["recurrence"]["weekdays"] == []
    assert monthly["recurrence"]["end_date"] == "2027-06-30"


@pytest.mark.parametrize(
    "rule",
    [
        {"frequency": "weekly"},
        {"frequency": "weekly", "weekdays": []},
        {"frequency": "weekly", "weekdays": [0]},
        {"frequency": "weekly", "weekdays": [8]},
        {"frequency": "weekly", "weekdays": [1, 1]},
        {"frequency": "monthly"},
        {"frequency": "monthly", "month_day": 32},
        {"frequency": "daily", "weekdays": [1]},
        {"frequency": "daily", "month_day": 3},
        {"frequency": "yearly"},
        {"frequency": "daily", "start_date": "2026-12-10", "end_date": "2026-12-09"},
    ],
)
def test_invalid_rules_are_422(logged_in: TestClient, db_session, rule):
    space = make_space(db_session)
    task = make_task(db_session, space)
    assert _put_rule(logged_in, task, **rule).status_code == 422


def test_a_task_with_steps_cannot_become_recurring(logged_in: TestClient, db_session):
    space = make_space(db_session)
    task = make_task(db_session, space)
    make_step(db_session, task)

    response = _put_rule(logged_in, task, frequency="daily")

    assert response.status_code == 422
    assert response.json() == {"detail": "A task with steps can't be recurring"}


def test_recurring_task_detail_shows_its_rule(logged_in: TestClient, db_session):
    space = make_space(db_session)
    task = make_recurring(db_session, space, frequency="weekly", weekdays=[1, 3, 5])

    body = logged_in.get(f"/api/tasks/{task.id}").json()
    assert body["recurrence"]["weekdays"] == [1, 3, 5]


def test_non_recurring_task_has_no_rule(logged_in: TestClient, db_session):
    task = make_task(db_session, make_space(db_session))
    assert logged_in.get(f"/api/tasks/{task.id}").json()["recurrence"] is None


def test_remove_recurrence(logged_in: TestClient, db_session: Session):
    space = make_space(db_session)
    task = make_recurring(db_session, space)
    make_occurrence(db_session, task, date(2026, 12, 9))

    response = logged_in.delete(f"/api/tasks/{task.id}/recurrence")

    assert response.status_code == 200
    assert response.json()["is_recurring"] is False
    assert response.json()["recurrence"] is None
    db_session.expire_all()
    assert db_session.scalar(select(func.count()).select_from(RecurrenceRule)) == 0
    assert db_session.scalar(select(func.count()).select_from(RecurringOccurrence)) == 0


def test_remove_recurrence_of_a_normal_task_is_409(logged_in: TestClient, db_session):
    task = make_task(db_session, make_space(db_session))
    assert logged_in.delete(f"/api/tasks/{task.id}/recurrence").status_code == 409


def test_unknown_task_is_404(logged_in: TestClient):
    response = logged_in.put(
        f"/api/tasks/{uuid.uuid4()}/recurrence", json={"frequency": "daily"}
    )
    assert response.status_code == 404


# --- Occurrences -----------------------------------------------------------------


def test_check_and_uncheck_an_occurrence(logged_in: TestClient, db_session: Session):
    space = make_space(db_session)
    task = make_recurring(db_session, space)

    done = logged_in.put(
        f"/api/tasks/{task.id}/occurrences/2026-12-10", json={"done": True}
    )
    assert done.status_code == 200
    assert done.json()["done"] is True
    assert done.json()["date"] == "2026-12-10"

    undone = logged_in.put(
        f"/api/tasks/{task.id}/occurrences/2026-12-10", json={"done": False}
    )
    assert undone.json()["done"] is False

    db_session.expire_all()
    [row] = db_session.scalars(select(RecurringOccurrence)).all()
    assert row.done is False
    assert row.completed_at is None


def test_occurrences_are_independent(logged_in: TestClient, db_session: Session):
    space = make_space(db_session)
    task = make_recurring(db_session, space)
    logged_in.put(f"/api/tasks/{task.id}/occurrences/2026-12-09", json={"done": True})
    logged_in.put(f"/api/tasks/{task.id}/occurrences/2026-12-10", json={"done": True})
    logged_in.put(f"/api/tasks/{task.id}/occurrences/2026-12-09", json={"done": False})

    db_session.expire_all()
    rows = {r.date: r.done for r in db_session.scalars(select(RecurringOccurrence))}
    assert rows == {date(2026, 12, 9): False, date(2026, 12, 10): True}


def test_occurrence_on_a_non_matching_day_is_422(logged_in: TestClient, db_session):
    space = make_space(db_session)
    task = make_recurring(db_session, space, frequency="weekly", weekdays=[1])
    response = logged_in.put(
        f"/api/tasks/{task.id}/occurrences/2026-12-10", json={"done": True}
    )
    assert response.status_code == 422
    assert response.json() == {"detail": "The task doesn't occur on that date"}


def test_occurrence_of_a_normal_task_is_422(logged_in: TestClient, db_session):
    task = make_task(db_session, make_space(db_session))
    response = logged_in.put(
        f"/api/tasks/{task.id}/occurrences/2026-12-10", json={"done": True}
    )
    assert response.status_code == 422
