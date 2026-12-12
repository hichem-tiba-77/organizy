"""Plan a day (decision 37): what's worth pinning, grouped; pin priority; carry-over Undo."""

from datetime import date, timedelta

from fastapi.testclient import TestClient

from tests.factories import make_pin, make_recurring, make_space, make_step, make_task

DAY = date(2026, 12, 10)  # the FakeClock's today
TOMORROW = DAY + timedelta(days=1)


def _plan(client: TestClient, day: date) -> dict:
    response = client.get("/api/agenda/plan", params={"date": day.isoformat()})
    assert response.status_code == 200, response.text
    return response.json()


def _titles(group: list[dict]) -> list[str]:
    return [t["title"] for t in group]


def test_plan_groups_open_tasks_once_each(logged_in: TestClient, db_session):
    space = make_space(db_session)
    make_task(db_session, space, "Late", due_date=DAY - timedelta(days=2))
    make_task(db_session, space, "Due that day", due_date=TOMORROW)
    make_task(db_session, space, "Soon", due_date=TOMORROW + timedelta(days=2))
    make_task(db_session, space, "Later", due_date=TOMORROW + timedelta(days=10))
    make_task(
        db_session,
        space,
        "Nudge them",
        status="waiting",
        waiting_on_text="Example Partner",
        nudge_on=DAY,
    )
    make_task(db_session, space, "Big one", priority="high")
    # High priority AND overdue: listed once, under the first group (overdue).
    make_task(
        db_session, space, "Late and big", priority="high", due_date=DAY - timedelta(1)
    )
    make_task(db_session, space, "Started", status="in_progress")
    make_task(db_session, space, "Someday")

    plan = _plan(logged_in, TOMORROW)

    assert _titles(plan["overdue"]) == ["Late", "Late and big"]
    assert _titles(plan["due"]) == ["Due that day"]
    assert _titles(plan["soon"]) == ["Soon"]
    assert _titles(plan["waiting"]) == ["Nudge them"]
    assert _titles(plan["important"]) == ["Big one"]
    assert _titles(plan["in_progress"]) == ["Started"]
    assert set(_titles(plan["other"])) == {"Later", "Someday"}


def test_plan_skips_done_recurring_archived_and_already_pinned(
    logged_in: TestClient, db_session
):
    space = make_space(db_session)
    archived = make_space(db_session, "Old club", archived=True)
    make_task(db_session, space, "Done", status="done", due_date=TOMORROW)
    make_recurring(db_session, space, "Daily study")
    make_task(db_session, archived, "In archived space", due_date=TOMORROW)
    pinned = make_task(db_session, space, "Pinned that day", due_date=TOMORROW)
    make_pin(db_session, task=pinned, on=TOMORROW)
    free = make_task(db_session, space, "Pinned another day", due_date=TOMORROW)
    make_pin(db_session, task=free, on=DAY)

    plan = _plan(logged_in, TOMORROW)

    everything = [t for group in plan.values() for t in group]
    assert _titles(everything) == ["Pinned another day"]


def test_overdue_is_relative_to_today_not_the_planned_day(
    logged_in: TestClient, db_session
):
    space = make_space(db_session)
    make_task(db_session, space, "Due today", due_date=DAY)

    # Planning tomorrow: today's task isn't overdue yet, but it's due soon.
    plan = _plan(logged_in, TOMORROW)
    assert _titles(plan["overdue"]) == []
    assert _titles(plan["soon"]) == ["Due today"]
    # Planning today: it's due that day.
    assert _titles(_plan(logged_in, DAY)["due"]) == ["Due today"]


def test_pins_carry_their_task_priority(logged_in: TestClient, db_session):
    space = make_space(db_session)
    task = make_task(db_session, space, "Big one", priority="high")
    step = make_step(db_session, task, "First part")
    make_pin(db_session, task=task)
    make_pin(db_session, step=step, position=1)

    pins = logged_in.get("/api/agenda", params={"date": DAY.isoformat()}).json()["pins"]
    assert [p["priority"] for p in pins] == ["high", "high"]


def test_carry_over_returns_the_moved_pins_for_undo(logged_in: TestClient, db_session):
    space = make_space(db_session)
    open_task = make_task(db_session, space, "Open")
    done_task = make_task(db_session, space, "Done", status="done")
    moved = make_pin(db_session, task=open_task)
    make_pin(db_session, task=done_task, position=1)

    body = logged_in.post(
        "/api/pins/carry-over", json={"from_date": DAY.isoformat()}
    ).json()

    assert body["moved"] == 1
    assert body["pin_ids"] == [str(moved.id)]


def test_plan_edges_soon_limit_waiting_without_nudge_and_past_days(
    logged_in: TestClient, db_session
):
    space = make_space(db_session)
    make_task(db_session, space, "Day plus 3", due_date=TOMORROW + timedelta(days=3))
    make_task(db_session, space, "Day plus 4", due_date=TOMORROW + timedelta(days=4))
    make_task(db_session, space, "Waiting, no nudge", status="waiting")
    make_task(
        db_session,
        space,
        "Waiting, nudge later",
        status="waiting",
        nudge_on=TOMORROW + timedelta(days=5),
    )

    plan = _plan(logged_in, TOMORROW)
    assert _titles(plan["soon"]) == ["Day plus 3"]
    assert _titles(plan["waiting"]) == []
    assert set(_titles(plan["other"])) == {
        "Day plus 4",
        "Waiting, no nudge",
        "Waiting, nudge later",
    }

    # A past day still works; "overdue" stays relative to the real today.
    past = _plan(logged_in, DAY - timedelta(days=3))
    assert _titles(past["overdue"]) == []
