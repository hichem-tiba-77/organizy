"""Pins: pin a task or step to a day; done is derived from the target."""

import uuid
from datetime import date

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Pin, Step, Task
from tests.factories import (
    make_pin,
    make_recurring,
    make_space,
    make_step,
    make_task,
)

DAY = "2026-12-10"


def test_pin_a_task(logged_in: TestClient, db_session):
    space = make_space(db_session, color="violet")
    task = make_task(db_session, space, "English Coffee")

    response = logged_in.post("/api/pins", json={"date": DAY, "task_id": str(task.id)})

    assert response.status_code == 201
    body = response.json()
    assert body["date"] == DAY
    assert body["kind"] == "task"
    assert body["task_id"] == str(task.id)
    assert body["step_id"] is None
    assert body["title"] == "English Coffee"
    assert body["done"] is False
    assert body["space_id"] == str(space.id)
    assert body["space_archived"] is False
    assert body["position"] == 0


def test_pin_a_step_shows_its_parent_task(logged_in: TestClient, db_session):
    space = make_space(db_session)
    task = make_task(db_session, space, "English Coffee")
    step = make_step(db_session, task, "Poster")

    body = logged_in.post(
        "/api/pins", json={"date": DAY, "step_id": str(step.id)}
    ).json()

    assert body["kind"] == "step"
    assert body["step_id"] == str(step.id)
    assert body["task_id"] == str(task.id)
    assert body["title"] == "Poster"
    assert body["task_title"] == "English Coffee"


def test_a_task_pin_counts_its_open_steps(logged_in: TestClient, db_session):
    """User test 6: checking a task pin finishes the whole task (spec), so
    Today can warn "2 steps still open". Step pins have none of their own."""
    space = make_space(db_session)
    task = make_task(db_session, space, "English Coffee")
    poster = make_step(db_session, task, "Poster", done=True)
    make_step(db_session, task, "Room", position=1)
    make_step(db_session, task, "Recap", position=2)
    make_pin(db_session, task=task)
    make_pin(db_session, step=poster)

    pins = logged_in.get("/api/agenda", params={"date": DAY}).json()["pins"]

    assert [(p["kind"], p["open_steps"]) for p in pins] == [("task", 2), ("step", 0)]


def test_pins_go_to_the_end_of_their_day(logged_in: TestClient, db_session):
    space = make_space(db_session)
    make_pin(db_session, task=make_task(db_session, space, "A"), position=4)
    other_day = make_task(db_session, space, "B")
    make_pin(db_session, task=other_day, on=date(2026, 12, 11), position=9)
    task = make_task(db_session, space, "C")

    body = logged_in.post("/api/pins", json={"date": DAY, "task_id": str(task.id)})
    assert body.json()["position"] == 5


def test_pin_needs_exactly_one_target(logged_in: TestClient, db_session):
    space = make_space(db_session)
    task = make_task(db_session, space)
    step = make_step(db_session, task)

    neither = logged_in.post("/api/pins", json={"date": DAY})
    both = logged_in.post(
        "/api/pins",
        json={"date": DAY, "task_id": str(task.id), "step_id": str(step.id)},
    )
    assert neither.status_code == 422
    assert both.status_code == 422


def test_pin_unknown_target_is_404(logged_in: TestClient):
    response = logged_in.post(
        "/api/pins", json={"date": DAY, "task_id": str(uuid.uuid4())}
    )
    assert response.status_code == 404


def test_recurring_templates_cannot_be_pinned(logged_in: TestClient, db_session):
    task = make_recurring(db_session, make_space(db_session))
    response = logged_in.post("/api/pins", json={"date": DAY, "task_id": str(task.id)})
    assert response.status_code == 422
    assert response.json() == {
        "detail": "Recurring tasks appear on their days automatically"
    }


def test_same_target_twice_on_a_day_is_409(logged_in: TestClient, db_session):
    task = make_task(db_session, make_space(db_session))
    make_pin(db_session, task=task)
    response = logged_in.post("/api/pins", json={"date": DAY, "task_id": str(task.id)})
    assert response.status_code == 409
    assert response.json() == {"detail": "Already pinned to that day"}


# --- Done is the target's done ---------------------------------------------------


def test_checking_a_task_pin_completes_the_task(
    logged_in: TestClient, db_session: Session
):
    task = make_task(db_session, make_space(db_session))
    pin = make_pin(db_session, task=task)

    body = logged_in.patch(f"/api/pins/{pin.id}", json={"done": True}).json()

    assert body["done"] is True
    db_session.expire_all()
    assert db_session.get(Task, task.id).status == "done"


def test_unchecking_a_task_pin_reopens_the_task(
    logged_in: TestClient, db_session: Session
):
    task = make_task(db_session, make_space(db_session), status="done")
    pin = make_pin(db_session, task=task)

    body = logged_in.patch(f"/api/pins/{pin.id}", json={"done": False}).json()

    assert body["done"] is False
    db_session.expire_all()
    assert db_session.get(Task, task.id).status == "todo"


def test_checking_a_step_pin_checks_the_step_and_can_auto_complete(
    logged_in: TestClient, db_session: Session
):
    task = make_task(db_session, make_space(db_session), status="in_progress")
    make_step(db_session, task, "A", 3, done=True)
    last = make_step(db_session, task, "B", 1)
    pin = make_pin(db_session, step=last)

    body = logged_in.patch(f"/api/pins/{pin.id}", json={"done": True}).json()

    assert body["done"] is True
    db_session.expire_all()
    assert db_session.get(Step, last.id).done is True
    finished = db_session.get(Task, task.id)
    assert finished.status == "done"
    assert finished.progress == 100


def test_a_pin_follows_its_target(logged_in: TestClient, db_session):
    # Finishing the task from its panel also shows the pin as done.
    task = make_task(db_session, make_space(db_session))
    make_pin(db_session, task=task)
    logged_in.post(f"/api/tasks/{task.id}/complete")

    [pin] = logged_in.get("/api/agenda", params={"date": DAY}).json()["pins"]
    assert pin["done"] is True


# --- Move, delete, reorder, carry-over ---------------------------------------------


def test_move_a_pin_to_another_day(logged_in: TestClient, db_session):
    space = make_space(db_session)
    make_pin(db_session, task=make_task(db_session, space, "X"), on=date(2026, 12, 11))
    pin = make_pin(db_session, task=make_task(db_session, space, "Y"))

    body = logged_in.patch(f"/api/pins/{pin.id}", json={"date": "2026-12-11"}).json()

    assert body["date"] == "2026-12-11"
    assert body["position"] == 1


def test_moving_onto_a_day_where_it_is_already_pinned_is_409(
    logged_in: TestClient, db_session
):
    task = make_task(db_session, make_space(db_session))
    make_pin(db_session, task=task, on=date(2026, 12, 11))
    pin = make_pin(db_session, task=task)

    response = logged_in.patch(f"/api/pins/{pin.id}", json={"date": "2026-12-11"})
    assert response.status_code == 409


def test_delete_pin_keeps_the_task(logged_in: TestClient, db_session: Session):
    task = make_task(db_session, make_space(db_session))
    pin = make_pin(db_session, task=task)
    pin_id = pin.id

    assert logged_in.delete(f"/api/pins/{pin_id}").status_code == 204
    db_session.expire_all()
    assert db_session.get(Task, task.id) is not None
    assert logged_in.delete(f"/api/pins/{pin_id}").status_code == 404


def test_reorder_pins_of_a_day(logged_in: TestClient, db_session):
    space = make_space(db_session)
    a = make_pin(db_session, task=make_task(db_session, space, "A"), position=0)
    b = make_pin(db_session, task=make_task(db_session, space, "B"), position=1)

    response = logged_in.put(
        "/api/pins/order", json={"date": DAY, "ids": [str(b.id), str(a.id)]}
    )

    assert response.status_code == 200
    assert [p["title"] for p in response.json()] == ["B", "A"]


def test_reorder_rejects_a_pin_of_another_day(logged_in: TestClient, db_session):
    space = make_space(db_session)
    mine = make_pin(db_session, task=make_task(db_session, space, "A"))
    other = make_pin(
        db_session, task=make_task(db_session, space, "B"), on=date(2026, 12, 11)
    )
    response = logged_in.put(
        "/api/pins/order", json={"date": DAY, "ids": [str(other.id), str(mine.id)]}
    )
    assert response.status_code == 422


def test_carry_over_moves_only_unfinished_pins(
    logged_in: TestClient, db_session: Session
):
    space = make_space(db_session)
    make_pin(db_session, task=make_task(db_session, space, "Open"), position=0)
    make_pin(
        db_session,
        task=make_task(db_session, space, "Done", status="done"),
        position=1,
    )
    make_pin(
        db_session,
        task=make_task(db_session, space, "Already there"),
        on=date(2026, 12, 11),
    )
    open_step_task = make_task(db_session, space, "Parent")
    make_pin(db_session, step=make_step(db_session, open_step_task, "Step"), position=2)
    make_recurring(db_session, space)  # occurrences are never carried over

    response = logged_in.post("/api/pins/carry-over", json={"from_date": DAY})

    assert response.status_code == 200
    body = response.json()
    assert (body["moved"], body["to_date"]) == (2, "2026-12-11")
    assert len(body["pin_ids"]) == 2
    db_session.expire_all()
    by_day: dict[date, list[str]] = {}
    for pin in db_session.scalars(select(Pin).order_by(Pin.date, Pin.position)):
        by_day.setdefault(pin.date, []).append(str(pin.task_id or pin.step_id))
    assert len(by_day[date(2026, 12, 10)]) == 1  # the done one stays
    assert len(by_day[date(2026, 12, 11)]) == 3  # appended after the existing pin


def test_carry_over_drops_a_duplicate_already_pinned_tomorrow(
    logged_in: TestClient, db_session: Session
):
    task = make_task(db_session, make_space(db_session))
    make_pin(db_session, task=task)
    make_pin(db_session, task=task, on=date(2026, 12, 11))

    body = logged_in.post("/api/pins/carry-over", json={"from_date": DAY}).json()

    assert body["moved"] == 1
    db_session.expire_all()
    assert [p.date for p in db_session.scalars(select(Pin))] == [date(2026, 12, 11)]
