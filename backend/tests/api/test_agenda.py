"""Today page: events, birthdays, routine, pins, suggestions; overview; /meta."""

from datetime import UTC, date, datetime, time

from fastapi.testclient import TestClient

from tests.conftest import FakeClock
from tests.factories import (
    make_event,
    make_occurrence,
    make_person,
    make_pin,
    make_recurring,
    make_space,
    make_step,
    make_task,
)

DAY = date(2026, 12, 10)  # the FakeClock's today in Algiers (a Thursday)


def _agenda(client: TestClient, day: date | None = None) -> dict:
    params = {"date": day.isoformat()} if day else {}
    response = client.get("/api/agenda", params=params)
    assert response.status_code == 200, response.text
    return response.json()


def test_meta_gives_server_today_timezone_and_week_start(
    logged_in: TestClient, clock: FakeClock
):
    clock.now_instant = datetime(2026, 12, 10, 23, 30, tzinfo=UTC)  # 00:30 in Algiers
    assert logged_in.get("/api/meta").json() == {
        "timezone": "Africa/Algiers",
        "week_start": "sunday",
        "today": "2026-12-11",
        # Phones typed without a country code are read as Algerian numbers.
        "phone_prefix": "+213",
    }


def test_agenda_defaults_to_today_in_algiers(logged_in: TestClient, clock: FakeClock):
    clock.now_instant = datetime(2026, 12, 10, 23, 30, tzinfo=UTC)
    body = _agenda(logged_in)
    assert body["date"] == "2026-12-11"
    assert body["is_today"] is True


def test_events_are_sorted_by_time(logged_in: TestClient, db_session):
    space = make_space(db_session)
    make_event(db_session, space, "Afternoon", on=DAY, start=time(14, 0))
    make_event(db_session, None, "Morning", on=DAY, start=time(9, 30))
    make_event(db_session, space, "Tomorrow", on=date(2026, 12, 11))

    events = _agenda(logged_in, DAY)["events"]

    assert [e["title"] for e in events] == ["Morning", "Afternoon"]
    assert events[0]["start_time"] == "09:30:00"


def test_birthdays_of_the_day(logged_in: TestClient, db_session):
    make_person(db_session, "Sam Example", birthday=(10, 12, 2000))
    make_person(db_session, "Kim Example", birthday=(10, 12))
    make_person(db_session, "Lee Example", birthday=(11, 12, 2000))

    birthdays = _agenda(logged_in, DAY)["birthdays"]

    assert [(b["full_name"], b["age"]) for b in birthdays] == [
        ("Kim Example", None),
        ("Sam Example", 26),
    ]


def test_feb_29_birthday_shows_on_feb_28_in_non_leap_years(
    logged_in: TestClient, db_session
):
    make_person(db_session, "Leap Example", birthday=(29, 2, 2004))
    names = [b["full_name"] for b in _agenda(logged_in, date(2027, 2, 28))["birthdays"]]
    assert names == ["Leap Example"]


def test_routine_lists_matching_occurrences_with_done_state(
    logged_in: TestClient, db_session
):
    space = make_space(db_session, "Studies")
    study = make_recurring(db_session, space, "AZ-104 study")
    post = make_recurring(
        db_session, space, "Instagram post", frequency="weekly", weekdays=[4]
    )
    make_recurring(db_session, space, "Mondays", frequency="weekly", weekdays=[1])
    make_occurrence(db_session, study, DAY)

    routine = _agenda(logged_in, DAY)["routine"]

    assert [(r["title"], r["done"]) for r in routine] == [
        ("AZ-104 study", True),
        ("Instagram post", False),
    ]
    assert routine[1]["task_id"] == str(post.id)
    assert routine[1]["space_id"] == str(space.id)


def test_pins_are_ordered_with_derived_done(logged_in: TestClient, db_session):
    space = make_space(db_session)
    task = make_task(db_session, space, "English Coffee")
    step = make_step(db_session, task, "Poster", done=True)
    make_pin(db_session, task=task, position=1)
    make_pin(db_session, step=step, position=0)

    pins = _agenda(logged_in, DAY)["pins"]

    assert [(p["title"], p["done"]) for p in pins] == [
        ("Poster", True),
        ("English Coffee", False),
    ]


def test_suggestions_are_tasks_due_that_day_and_not_pinned(
    logged_in: TestClient, db_session
):
    space = make_space(db_session)
    make_task(db_session, space, "Due, free", due_date=DAY)
    pinned = make_task(db_session, space, "Due, pinned", due_date=DAY)
    make_pin(db_session, task=pinned)
    make_task(db_session, space, "Due, done", due_date=DAY, status="done")
    make_task(db_session, space, "Due tomorrow", due_date=date(2026, 12, 11))

    suggestions = _agenda(logged_in, DAY)["suggestions"]
    assert [t["title"] for t in suggestions] == ["Due, free"]


def test_archived_spaces_hide_routine_and_suggestions_but_not_pins(
    logged_in: TestClient, db_session
):
    archived = make_space(db_session, "Old club", archived=True)
    make_recurring(db_session, archived, "Old routine")
    make_task(db_session, archived, "Old due", due_date=DAY)
    pinned = make_task(db_session, archived, "Old pinned")
    make_pin(db_session, task=pinned)

    body = _agenda(logged_in, DAY)

    assert body["routine"] == []
    assert body["suggestions"] == []
    [pin] = body["pins"]
    assert pin["title"] == "Old pinned"
    assert pin["space_archived"] is True


def test_previous_day_unfinished_count(logged_in: TestClient, db_session):
    space = make_space(db_session)
    yesterday = date(2026, 12, 9)
    make_pin(db_session, task=make_task(db_session, space, "A"), on=yesterday)
    make_pin(
        db_session,
        task=make_task(db_session, space, "B", status="done"),
        on=yesterday,
    )

    assert _agenda(logged_in, DAY)["previous_day_unfinished"] == 1


def test_overview_counts_per_day(logged_in: TestClient, db_session):
    space = make_space(db_session)
    make_recurring(db_session, space, "Daily")
    make_event(db_session, space, "Meeting", on=DAY)
    make_pin(db_session, task=make_task(db_session, space, "A"))
    make_pin(db_session, task=make_task(db_session, space, "B", status="done"))
    make_person(db_session, "Lee Example", birthday=(11, 12))

    response = logged_in.get(
        "/api/agenda/overview", params={"start": DAY.isoformat(), "days": 3}
    )

    assert response.status_code == 200
    days = response.json()
    assert [d["date"] for d in days] == ["2026-12-10", "2026-12-11", "2026-12-12"]
    assert days[0] == {
        "date": "2026-12-10",
        "events": 1,
        "birthdays": 0,
        "routine": 1,
        "routine_done": 0,
        "pins": 2,
        "pins_done": 1,
        "due": 0,
    }
    assert days[1]["birthdays"] == 1
    assert days[1]["pins"] == 0


def test_overview_counts_open_tasks_due_each_day(logged_in: TestClient, db_session):
    """The day chips get a dot for a day with a due task (user test polish)."""
    space = make_space(db_session)
    archived = make_space(db_session, "Old", archived=True)
    tomorrow = date(2026, 12, 11)
    make_task(db_session, space, "Poster", due_date=tomorrow)
    make_task(db_session, space, "Room", due_date=tomorrow, status="in_progress")
    make_task(db_session, space, "Done one", due_date=tomorrow, status="done")
    make_task(db_session, archived, "Hidden", due_date=tomorrow)
    # Pinned or not, an open due task counts (the dot means "something due").
    make_pin(
        db_session,
        task=make_task(db_session, space, "Pinned", due_date=tomorrow),
        on=tomorrow,
    )
    # Recurring templates have no due date (a CHECK forbids it).
    make_recurring(db_session, space, "Daily")
    # Past the last day asked for: not counted.
    make_task(db_session, space, "Later", due_date=date(2026, 12, 12))
    db_session.flush()

    response = logged_in.get(
        "/api/agenda/overview", params={"start": DAY.isoformat(), "days": 2}
    )

    assert [d["due"] for d in response.json()] == [0, 3]


def test_overview_days_are_limited(logged_in: TestClient):
    response = logged_in.get("/api/agenda/overview", params={"days": 32})
    assert response.status_code == 422
