"""Gaps found by the 2026-12-14 review (docs/REVIEW-2026-12-14.md, Part 2).

Each test names the review item it covers (B3, B6, B8, B11, B12) or the rule
that had no API-level test before.
"""

import io
from datetime import UTC, date, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.storage import LocalStorage
from app.models import AuthSession, PersonJob
from app.services import people as people_service
from app.services import pins as pin_service
from tests.conftest import TEST_PASSWORD, FakeClock
from tests.factories import make_person, make_recurring, make_space, make_task

DAY = date(2026, 12, 10)  # the FakeClock's today in Algiers (a Thursday)


def _routine(client: TestClient, day: date) -> list[str]:
    response = client.get("/api/agenda", params={"date": day.isoformat()})
    assert response.status_code == 200, response.text
    return [item["title"] for item in response.json()["routine"]]


# --- Recurring start / end dates through the API -----------------------------


def test_recurring_task_shows_only_between_its_start_and_end_dates(
    logged_in: TestClient, db_session: Session
):
    space = make_space(db_session)
    task = make_task(db_session, space, "Gym")
    response = logged_in.put(
        f"/api/tasks/{task.id}/recurrence",
        json={
            "frequency": "daily",
            "start_date": "2026-12-12",
            "end_date": "2026-12-14",
        },
    )
    assert response.status_code == 200, response.text

    assert _routine(logged_in, date(2026, 12, 11)) == []
    assert _routine(logged_in, date(2026, 12, 12)) == ["Gym"]
    assert _routine(logged_in, date(2026, 12, 14)) == ["Gym"]
    assert _routine(logged_in, date(2026, 12, 15)) == []


def test_monthly_day_31_falls_on_the_last_day_of_february(
    logged_in: TestClient, db_session: Session
):
    space = make_space(db_session)
    make_recurring(db_session, space, "Rent", frequency="monthly", month_day=31)

    assert _routine(logged_in, date(2027, 2, 28)) == ["Rent"]
    assert _routine(logged_in, date(2027, 2, 27)) == []


# --- Dashboard "Overdue" around local midnight --------------------------------


@pytest.mark.parametrize(
    ("utc_instant", "overdue"),
    [
        # 22:59 UTC = 23:59 in Algiers on Dec 10: a task due Dec 10 is not late yet.
        (datetime(2026, 12, 10, 22, 59, tzinfo=UTC), []),
        # 23:01 UTC = 00:01 in Algiers on Dec 11: now it is overdue.
        (datetime(2026, 12, 10, 23, 1, tzinfo=UTC), ["Due Dec 10"]),
    ],
)
def test_overdue_flips_at_local_midnight_not_utc(
    logged_in: TestClient,
    db_session: Session,
    clock: FakeClock,
    utc_instant: datetime,
    overdue: list[str],
):
    space = make_space(db_session)
    make_task(db_session, space, "Due Dec 10", due_date=DAY)
    clock.now_instant = utc_instant

    body = logged_in.get("/api/dashboard").json()

    assert [item["title"] for item in body["overdue"]] == overdue


# --- Config -------------------------------------------------------------------


@pytest.mark.parametrize(
    ("value", "iso"), [("Monday", 1), (" SATURDAY ", 6), ("sunday", 7)]
)
def test_week_start_env_is_case_and_space_insensitive(monkeypatch, value, iso):
    monkeypatch.setenv("WEEK_START", value)
    assert Settings(_env_file=None).week_start_iso == iso


def test_unknown_week_start_is_refused(monkeypatch):
    monkeypatch.setenv("WEEK_START", "funday")
    with pytest.raises(ValueError):
        Settings(_env_file=None)


# --- Storage and photos -------------------------------------------------------


@pytest.mark.parametrize("key", ["../outside.jpg", "people/../../x.jpg", "/etc/x"])
def test_storage_refuses_keys_that_escape_the_uploads_folder(tmp_path, key):
    storage = LocalStorage(tmp_path / "uploads")
    with pytest.raises(ValueError, match="escapes"):
        storage.save(key, b"data")


def test_images_over_40_megapixels_are_refused(logged_in: TestClient, db_session):
    person = make_person(db_session)
    buf = io.BytesIO()
    # 8000 x 5001 = 40.008 MP, a tiny PNG because it is one flat color.
    Image.new("1", (8000, 5001)).save(buf, "PNG")

    response = logged_in.put(
        f"/api/people/{person.id}/photo",
        files={"file": ("big.png", buf.getvalue(), "image/png")},
    )

    assert response.status_code == 415


# --- B3: a unique-index race returns 409, not 500 -----------------------------


def test_unique_violation_from_a_race_is_409(
    logged_in: TestClient, db_session: Session, monkeypatch
):
    space = make_space(db_session)
    task = make_task(db_session, space, "Poster")
    first = logged_in.post(
        "/api/pins", json={"date": DAY.isoformat(), "task_id": str(task.id)}
    )
    assert first.status_code == 201, first.text
    # Simulate a second request that passed the "already pinned?" check before
    # the first one committed: only the database's unique index can stop it.
    monkeypatch.setattr(pin_service, "_same_target_on", lambda *a, **k: None)

    second = logged_in.post(
        "/api/pins", json={"date": DAY.isoformat(), "task_id": str(task.id)}
    )

    assert second.status_code == 409
    assert "detail" in second.json()


# --- B6: create_person without a clock ----------------------------------------


def test_create_person_with_a_note_works_without_a_clock(db_session: Session):
    person = people_service.create_person(
        db_session, {"full_name": "Nora Example", "notes": "Met at the fair"}
    )
    assert [note.text for note in person.notes] == ["Met at the fair"]


# --- B8: global search finds people by company and role -----------------------


def test_global_search_finds_people_by_company_and_role(
    logged_in: TestClient, db_session: Session
):
    person = make_person(db_session, "Sam Example")
    db_session.add(
        PersonJob(person_id=person.id, company="Acme Robotics", role="Recruiter")
    )
    db_session.flush()

    for query in ("acme", "recruiter"):
        hits = logged_in.get("/api/search", params={"q": query}).json()["people"]
        assert [hit["title"] for hit in hits] == ["Sam Example"], query


# --- B11: names match the UI's 60-character limit -----------------------------


def test_space_and_department_names_are_capped_at_60(
    logged_in: TestClient, db_session: Session
):
    ok = logged_in.post(
        "/api/spaces", json={"name": "x" * 60, "color": "indigo", "icon": "x"}
    )
    assert ok.status_code == 201
    too_long = logged_in.post(
        "/api/spaces", json={"name": "y" * 61, "color": "indigo", "icon": "x"}
    )
    assert too_long.status_code == 422

    space = make_space(db_session, "Horizon")
    dept = logged_in.post(
        f"/api/spaces/{space.id}/departments", json={"name": "d" * 61}
    )
    assert dept.status_code == 422


# --- B12: expired sessions are cleaned up ---------------------------------------


def test_login_removes_sessions_that_expired_long_ago(
    client: TestClient, db_session: Session, clock: FakeClock
):
    assert (
        client.post("/api/auth/login", json={"password": TEST_PASSWORD}).status_code
        == 200
    )
    # A month and a day later, the first session has expired without being touched.
    clock.now_instant = clock.now_instant + timedelta(days=31)
    client.cookies.clear()

    assert (
        client.post("/api/auth/login", json={"password": TEST_PASSWORD}).status_code
        == 200
    )

    count = db_session.scalar(select(func.count()).select_from(AuthSession))
    assert count == 1
