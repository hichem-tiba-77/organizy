"""Home dashboard (SPEC Home; decisions 16, 18-21).

The FakeClock's today is Thursday 2026-12-10 (Africa/Algiers). With the default
WEEK_START=sunday the week ends Saturday 2026-12-12, so "this week" = Dec 11-12.
"""

import uuid
from datetime import UTC, date, datetime

import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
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


def _dashboard(client: TestClient, **params) -> dict:
    response = client.get("/api/dashboard", params=params)
    assert response.status_code == 200, response.text
    return response.json()


def _titles(items: list[dict]) -> list[str]:
    return [item["title"] for item in items]


# --- Overdue / Today / This week ------------------------------------------------


def test_date_sections_split_without_overlap(logged_in: TestClient, db_session):
    space = make_space(db_session)
    make_task(db_session, space, "Late", due_date=date(2026, 12, 8))
    make_task(db_session, space, "Due today", due_date=date(2026, 12, 10))
    make_task(db_session, space, "Friday", due_date=date(2026, 12, 11))
    make_task(db_session, space, "Saturday", due_date=date(2026, 12, 12))
    make_task(db_session, space, "Next week", due_date=date(2026, 12, 13))
    make_task(db_session, space, "No date")
    make_task(db_session, space, "Done late", due_date=date(2026, 12, 1), status="done")

    body = _dashboard(logged_in)

    assert body["today"] == "2026-12-10"
    assert body["week_end"] == "2026-12-12"
    assert _titles(body["overdue"]) == ["Late"]
    assert _titles(body["due_today"]) == ["Due today"]
    assert _titles(body["this_week"]) == ["Friday", "Saturday"]
    late = body["overdue"][0]
    assert late["kind"] == "task"
    assert late["due_date"] == "2026-12-08"
    assert late["space_id"] == str(space.id)
    assert late["step_id"] is None


def test_week_start_monday_extends_this_week_to_sunday(
    logged_in: TestClient, db_session, settings: Settings
):
    settings.week_start = "monday"
    space = make_space(db_session)
    make_task(db_session, space, "Sunday", due_date=date(2026, 12, 13))

    body = _dashboard(logged_in)

    assert body["week_end"] == "2026-12-13"
    assert _titles(body["this_week"]) == ["Sunday"]


def test_on_the_last_day_of_the_week_this_week_is_empty(
    logged_in: TestClient, db_session, clock
):
    clock.now_instant = datetime(2026, 12, 12, 9, 0, tzinfo=UTC)  # Saturday
    space = make_space(db_session)
    make_task(db_session, space, "Sunday", due_date=date(2026, 12, 13))

    body = _dashboard(logged_in)

    assert body["week_end"] == "2026-12-12"
    assert body["this_week"] == []


def test_overdue_is_sorted_by_date_then_priority(logged_in: TestClient, db_session):
    space = make_space(db_session)
    make_task(db_session, space, "B low", due_date=date(2026, 12, 5), priority="low")
    make_task(db_session, space, "C older", due_date=date(2026, 12, 1))
    make_task(db_session, space, "A high", due_date=date(2026, 12, 5), priority="high")

    assert _titles(_dashboard(logged_in)["overdue"]) == ["C older", "A high", "B low"]


def test_steps_with_due_dates_show_with_their_task(logged_in: TestClient, db_session):
    space = make_space(db_session)
    task = make_task(db_session, space, "English Coffee")
    make_step(db_session, task, "Poster", due_date=date(2026, 12, 9))
    make_step(db_session, task, "Room", due_date=date(2026, 12, 10), position=1)
    make_step(db_session, task, "Done one", done=True, due_date=date(2026, 12, 9))
    finished = make_task(db_session, space, "Finished", status="done")
    make_step(db_session, finished, "Leftover", due_date=date(2026, 12, 9))

    body = _dashboard(logged_in)

    [step] = body["overdue"]
    assert step["kind"] == "step"
    assert step["title"] == "Poster"
    assert step["task_title"] == "English Coffee"
    assert step["task_id"] == str(task.id)
    assert step["step_id"] is not None
    assert _titles(body["due_today"]) == ["Room"]


def test_archived_spaces_are_hidden(logged_in: TestClient, db_session):
    archived = make_space(db_session, "Old club", archived=True)
    make_task(db_session, archived, "Hidden", due_date=date(2026, 12, 8))
    make_task(
        db_session,
        archived,
        "Hidden wait",
        status="waiting",
        waiting_on_text="Someone",
        nudge_on=date(2026, 12, 1),
    )
    make_task(db_session, archived, "Hidden active", status="in_progress")

    body = _dashboard(logged_in)

    assert body["overdue"] == []
    assert body["waiting"] == []
    assert body["active"] == []
    assert body["spaces"] == []


# --- Waiting -------------------------------------------------------------------------


def test_waiting_items_flag_late_nudges_first(logged_in: TestClient, db_session):
    space = make_space(db_session)
    person = make_person(db_session, "Alex Example")
    make_task(
        db_session,
        space,
        "Nudge today",
        status="waiting",
        waiting_on_text="Metwork",
        nudge_on=date(2026, 12, 10),
    )
    make_task(db_session, space, "No nudge", status="waiting", waiting_on_text="X")
    make_task(
        db_session,
        space,
        "Late",
        status="waiting",
        waiting_on_person_id=person.id,
        nudge_on=date(2026, 12, 9),
    )

    waiting = _dashboard(logged_in)["waiting"]

    assert _titles(waiting) == ["Late", "Nudge today", "No nudge"]
    assert [w["is_late"] for w in waiting] == [True, False, False]
    assert waiting[0]["waiting_on_name"] == "Alex Example"
    assert waiting[0]["waiting_on_person_id"] == str(person.id)
    assert waiting[1]["waiting_on_name"] == "Metwork"
    assert waiting[0]["nudge_on"] == "2026-12-09"


# --- Active ----------------------------------------------------------------------------


def test_active_tasks_are_the_in_progress_ones(logged_in: TestClient, db_session):
    space = make_space(db_session)
    task = make_task(db_session, space, "Half way", status="in_progress")
    make_step(db_session, task, "A", 1, done=True)
    make_step(db_session, task, "B", 1, position=1)
    make_task(db_session, space, "Not started")
    make_task(db_session, space, "Finished", status="done")

    [active] = _dashboard(logged_in)["active"]

    assert active["title"] == "Half way"
    assert active["progress"] == 50


def test_important_lists_high_priority_tasks_without_a_date(
    logged_in: TestClient, db_session
):
    space = make_space(db_session)
    # Oldest first: the older one's title sorts last, so the title can't decide.
    make_task(
        db_session,
        space,
        "Renew the passport",
        priority="high",
        created_at=datetime(2026, 11, 1, tzinfo=UTC),
    )
    make_task(
        db_session,
        space,
        "Apply for the visa",
        priority="high",
        created_at=datetime(2026, 12, 1, tzinfo=UTC),
    )
    # Shown elsewhere or not urgent: dated, in progress, waiting, done, not high.
    make_task(db_session, space, "Dated", priority="high", due_date=date(2026, 12, 20))
    make_task(db_session, space, "Going", priority="high", status="in_progress")
    make_task(db_session, space, "Blocked", priority="high", status="waiting")
    make_task(db_session, space, "Over", priority="high", status="done")
    make_task(db_session, space, "Someday", priority="medium")
    make_recurring(db_session, space, "Daily high").priority = "high"
    archived = make_space(db_session, "Old", archived=True)
    make_task(db_session, archived, "Hidden", priority="high")

    assert _titles(_dashboard(logged_in)["important"]) == [
        "Renew the passport",
        "Apply for the visa",
    ]


# --- Birthdays ---------------------------------------------------------------------------


def test_birthdays_today_through_seven_days(logged_in: TestClient, db_session):
    make_person(db_session, "Today Example", birthday=(10, 12, 2000))
    make_person(db_session, "Week Example", birthday=(17, 12))
    make_person(db_session, "Too late", birthday=(18, 12))
    make_person(db_session, "Passed", birthday=(9, 12))

    birthdays = _dashboard(logged_in)["birthdays"]

    assert [
        (b["full_name"], b["date"], b["age"], b["days_until"]) for b in birthdays
    ] == [
        ("Today Example", "2026-12-10", 26, 0),
        ("Week Example", "2026-12-17", None, 7),
    ]


def test_birthdays_wrap_over_new_year(logged_in: TestClient, db_session, clock):
    clock.now_instant = datetime(2026, 12, 28, 9, 0, tzinfo=UTC)
    make_person(db_session, "New Year Example", birthday=(2, 1, 2000))

    [birthday] = _dashboard(logged_in)["birthdays"]

    assert birthday["date"] == "2027-01-02"
    assert birthday["age"] == 27


# --- Space summaries ------------------------------------------------------------------


def test_space_summaries(logged_in: TestClient, db_session):
    horizon = make_space(db_session, "Horizon", position=0)
    studies = make_space(db_session, "Studies", position=1)
    make_space(db_session, "Old", archived=True)
    half = make_task(db_session, horizon, "Half", status="in_progress")
    make_step(db_session, half, "A", 1, done=True)
    make_step(db_session, half, "B", 1, position=1)
    make_task(db_session, horizon, "Done", status="done")  # counts as 100
    make_task(db_session, horizon, "Fresh")  # 0
    make_recurring(db_session, horizon)  # excluded

    spaces = _dashboard(logged_in)["spaces"]

    assert [s["name"] for s in spaces] == ["Horizon", "Studies"]
    horizon_card, studies_card = spaces
    assert horizon_card["open_tasks"] == 2
    assert horizon_card["total_tasks"] == 3
    assert horizon_card["average_progress"] == 50  # (50 + 100 + 0) / 3
    assert horizon_card["color"] == "indigo"
    assert studies_card["total_tasks"] == 0
    assert studies_card["average_progress"] is None
    assert studies.id is not None


def test_average_progress_rounds_half_up(logged_in: TestClient, db_session):
    space = make_space(db_session)
    make_task(db_session, space, "Done", status="done")
    make_task(db_session, space, "A")
    make_task(db_session, space, "B")
    make_task(db_session, space, "C")
    make_task(db_session, space, "D")
    make_task(db_session, space, "E")
    make_task(db_session, space, "F")
    make_task(db_session, space, "G")
    # 100 / 8 = 12.5 -> 13
    assert _dashboard(logged_in)["spaces"][0]["average_progress"] == 13


# --- Today preview and focus ---------------------------------------------------------


def test_today_preview_and_focus_counts(logged_in: TestClient, db_session):
    space = make_space(db_session)
    make_event(db_session, space, "Meeting", on=date(2026, 12, 10))
    make_event(db_session, space, "Tomorrow", on=date(2026, 12, 11))
    pinned = make_task(db_session, space, "Pinned")
    make_pin(db_session, task=pinned)
    routine = make_recurring(db_session, space, "AZ-104 study")
    make_occurrence(db_session, routine, date(2026, 12, 10))
    make_task(db_session, space, "Late", due_date=date(2026, 12, 1))
    make_task(db_session, space, "Today", due_date=date(2026, 12, 10))
    make_task(
        db_session,
        space,
        "Waiting",
        status="waiting",
        waiting_on_text="X",
        nudge_on=date(2026, 12, 1),
    )

    body = _dashboard(logged_in)

    preview = body["today_preview"]
    assert _titles(preview["events"]) == ["Meeting"]
    assert _titles(preview["pins"]) == ["Pinned"]
    assert [(r["title"], r["done"]) for r in preview["routine"]] == [
        ("AZ-104 study", True)
    ]
    assert body["focus"] == {"overdue": 1, "today": 1, "waiting_late": 1}


# --- Space filter ------------------------------------------------------------------------


def test_space_filter(logged_in: TestClient, db_session):
    horizon = make_space(db_session, "Horizon")
    studies = make_space(db_session, "Studies", position=1)
    for space in (horizon, studies):
        make_task(db_session, space, f"{space.name} late", due_date=date(2026, 12, 1))
        make_task(db_session, space, f"{space.name} active", status="in_progress")
        make_event(db_session, space, f"{space.name} meeting", on=date(2026, 12, 10))
        make_pin(db_session, task=make_task(db_session, space, f"{space.name} pin"))
    make_person(db_session, "Birthday Example", birthday=(11, 12))

    body = _dashboard(logged_in, space_id=str(horizon.id))

    assert _titles(body["overdue"]) == ["Horizon late"]
    assert _titles(body["active"]) == ["Horizon active"]
    assert _titles(body["today_preview"]["events"]) == ["Horizon meeting"]
    assert _titles(body["today_preview"]["pins"]) == ["Horizon pin"]
    assert [s["name"] for s in body["spaces"]] == ["Horizon"]
    assert len(body["birthdays"]) == 1  # birthdays are about people, not spaces


def test_unknown_space_filter_is_404(logged_in: TestClient):
    response = logged_in.get("/api/dashboard", params={"space_id": str(uuid.uuid4())})
    assert response.status_code == 404


@pytest.mark.parametrize("path", ["/api/dashboard", "/api/search?q=x"])
def test_needs_a_session(client: TestClient, path):
    assert client.get(path).status_code == 401


# --- Cost (B9) ---------------------------------------------------------------------


def test_done_tasks_are_counted_but_never_loaded(db_session, clock):
    """Home is read on every app start: finished tasks pile up forever, so
    they are counted in the database, not loaded with their steps and people."""
    from sqlalchemy import event

    from app.models import Task
    from app.services.dashboard import dashboard

    space = make_space(db_session)
    finished = make_task(db_session, space, "Finished", status="done")
    make_step(db_session, finished, "Old step", 1, done=True)
    make_task(db_session, space, "Open")
    db_session.flush()
    db_session.expunge_all()
    loaded: list[str] = []
    record = lambda task, _context: loaded.append(task.title)  # noqa: E731
    event.listen(Task, "load", record)
    try:
        body = dashboard(db_session, clock, week_start_iso=7)
    finally:
        event.remove(Task, "load", record)

    assert loaded == ["Open"]
    card = body["spaces"][0]
    assert (card["open_tasks"], card["total_tasks"]) == (1, 2)
    assert card["average_progress"] == 50  # (100 + 0) / 2
