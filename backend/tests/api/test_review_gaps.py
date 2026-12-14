"""Gaps found by the 2026-12-14 review (docs/REVIEW-2026-12-14.md, Part 2).

Each test names the review item it covers (B3, B6, B8, B11, B12) or the rule
that had no API-level test before.
"""

import io
from datetime import UTC, date, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from PIL import Image
from psycopg import errors as pg_errors
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from starlette.requests import Request

from app.core.config import Settings
from app.core.storage import LocalStorage
from app.main import _integrity_error_handler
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


# --- B6: a note made with the person gets the injected clock's time ----------


def test_create_person_note_uses_the_clock(db_session: Session, clock: FakeClock):
    person = people_service.create_person(
        db_session, {"full_name": "Nora Example", "notes": "Met at the fair"}, clock
    )
    db_session.flush()
    db_session.refresh(person)
    assert [note.text for note in person.notes] == ["Met at the fair"]
    assert person.notes[0].created_at == clock.now_utc()


# --- B8: global search finds people by company and role -----------------------


def _people_hits(client: TestClient, q: str) -> list[tuple[str, str | None]]:
    hits = client.get("/api/search", params={"q": q}).json()["people"]
    return [(hit["title"], hit["subtitle"]) for hit in hits]


def test_global_search_finds_people_by_company_and_role(
    logged_in: TestClient, db_session: Session
):
    person = make_person(db_session, "Sam Example", nickname="Sammy")
    db_session.add(
        PersonJob(person_id=person.id, company="Acme Robotics", role="Recruiter")
    )
    db_session.flush()

    # Found through the job: the subtitle says which job matched.
    assert _people_hits(logged_in, "acme") == [
        ("Sam Example", "Recruiter · Acme Robotics")
    ]
    assert _people_hits(logged_in, "recruiter") == [
        ("Sam Example", "Recruiter · Acme Robotics")
    ]
    # Found by name: the nickname stays the subtitle.
    assert _people_hits(logged_in, "sam") == [("Sam Example", "Sammy")]


def test_name_matches_rank_above_job_only_matches(
    logged_in: TestClient, db_session: Session
):
    worker = make_person(db_session, "Aaron Example")
    db_session.add(PersonJob(person_id=worker.id, company="Nova Labs"))
    make_person(db_session, "Nova Example")
    db_session.flush()

    assert [title for title, _ in _people_hits(logged_in, "nova")] == [
        "Nova Example",
        "Aaron Example",
    ]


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


def test_login_removes_expired_sessions_but_keeps_live_ones(
    client: TestClient, db_session: Session, clock: FakeClock
):
    def login() -> None:
        client.cookies.clear()
        response = client.post("/api/auth/login", json={"password": TEST_PASSWORD})
        assert response.status_code == 200

    login()  # session A, Dec 10: expires Jan 9
    clock.now_instant = clock.now_instant + timedelta(days=20)
    login()  # session B, Dec 30: still valid on Jan 10
    clock.now_instant = clock.now_instant + timedelta(days=11)
    login()  # session C, Jan 10: A expired untouched and is deleted, B is kept

    expiries = db_session.scalars(select(AuthSession.expires_at)).all()
    assert len(expiries) == 2
    assert all(expiry > clock.now_utc() for expiry in expiries)


# --- B3: every branch of the IntegrityError handler ----------------------------


@pytest.mark.parametrize(
    ("cause", "status"),
    [
        (pg_errors.UniqueViolation("dup"), 409),
        (pg_errors.ForeignKeyViolation("gone"), 409),
        (pg_errors.CheckViolation("rule"), 422),
        (pg_errors.NotNullViolation("null"), 500),
    ],
)
def test_integrity_errors_map_to_http_statuses(cause, status, caplog):
    request = Request(
        {"type": "http", "method": "POST", "path": "/api/x", "headers": []}
    )
    exc = IntegrityError("INSERT ...", {}, cause)

    response = _integrity_error_handler(request, exc)

    assert response.status_code == status
    assert caplog.records, "every integrity error is logged"
