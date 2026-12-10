"""Steps: weights, check/uncheck, auto-done on the transition only, reorder."""

import uuid
from datetime import datetime

import pytest
from fastapi.testclient import TestClient

from tests.conftest import FakeClock
from tests.factories import make_space, make_step, make_task


def _ts(value: str | None) -> datetime | None:
    return datetime.fromisoformat(value) if value else None


def _check(client: TestClient, step, done: bool = True):
    response = client.patch(f"/api/steps/{step.id}", json={"done": done})
    assert response.status_code == 200, response.text
    return response.json()


# --- Add -----------------------------------------------------------------------


def test_add_step_returns_step_and_task(logged_in: TestClient, db_session):
    space = make_space(db_session)
    task = make_task(db_session, space)

    response = logged_in.post(
        f"/api/tasks/{task.id}/steps",
        json={"title": " Authorization ", "weight": 3, "due_date": "2026-12-01"},
    )

    assert response.status_code == 201
    body = response.json()
    assert body["step"]["title"] == "Authorization"
    assert body["step"]["weight"] == 3
    assert body["step"]["done"] is False
    assert body["step"]["due_date"] == "2026-12-01"
    assert body["step"]["position"] == 0
    assert body["task"]["id"] == str(task.id)
    assert body["task"]["steps_total"] == 1
    assert body["task"]["progress"] == 0


def test_steps_default_to_small_and_go_last(logged_in: TestClient, db_session):
    space = make_space(db_session)
    task = make_task(db_session, space)
    make_step(db_session, task, "First", position=3)

    body = logged_in.post(f"/api/tasks/{task.id}/steps", json={"title": "Next"}).json()
    assert body["step"]["weight"] == 1
    assert body["step"]["position"] == 4


@pytest.mark.parametrize("weight", [0, 4, 2.5, "L"])
def test_only_weights_1_2_3_are_allowed(logged_in: TestClient, db_session, weight):
    space = make_space(db_session)
    task = make_task(db_session, space)
    response = logged_in.post(
        f"/api/tasks/{task.id}/steps", json={"title": "X", "weight": weight}
    )
    assert response.status_code == 422


def test_adding_a_step_lowers_progress(logged_in: TestClient, db_session):
    space = make_space(db_session)
    task = make_task(db_session, space, status="in_progress")
    make_step(db_session, task, "A", 1, done=True)

    body = logged_in.post(f"/api/tasks/{task.id}/steps", json={"title": "B"}).json()
    assert body["task"]["progress"] == 50


def test_adding_a_step_to_a_done_task_keeps_it_done(logged_in: TestClient, db_session):
    space = make_space(db_session)
    task = make_task(db_session, space, status="done")
    make_step(db_session, task, "A", 1, done=True)

    body = logged_in.post(f"/api/tasks/{task.id}/steps", json={"title": "B"}).json()

    assert body["task"]["status"] == "done"
    assert body["task"]["progress"] == 100  # done always shows 100


def test_a_step_can_be_created_done_without_auto_done(
    logged_in: TestClient, db_session, clock: FakeClock
):
    """Undo of a step delete re-creates it as it was. Creating is not a check, so
    reaching 100% this way must not complete the task (auto-done is a check rule).
    """
    space = make_space(db_session)
    task = make_task(db_session, space, status="in_progress")
    make_step(db_session, task, "A", 1, done=True)

    body = logged_in.post(
        f"/api/tasks/{task.id}/steps", json={"title": "B", "done": True}
    ).json()

    assert body["step"]["done"] is True
    assert body["step"]["done_at"] is not None
    assert body["task"]["progress"] == 100
    assert body["task"]["status"] == "in_progress"
    assert body["task"]["completed_at"] is None


def test_a_done_step_created_on_a_todo_task_keeps_it_todo(
    logged_in: TestClient, db_session
):
    space = make_space(db_session)
    task = make_task(db_session, space)

    body = logged_in.post(
        f"/api/tasks/{task.id}/steps", json={"title": "B", "done": True}
    ).json()

    assert body["task"]["status"] == "todo"


def test_add_step_to_unknown_task_is_404(logged_in: TestClient):
    response = logged_in.post(f"/api/tasks/{uuid.uuid4()}/steps", json={"title": "X"})
    assert response.status_code == 404


def test_recurring_tasks_cannot_have_steps(logged_in: TestClient, db_session):
    space = make_space(db_session)
    task = make_task(db_session, space, "AZ-104 study", is_recurring=True)

    response = logged_in.post(f"/api/tasks/{task.id}/steps", json={"title": "X"})

    assert response.status_code == 422
    assert response.json() == {"detail": "Recurring tasks can't have steps"}


# --- Check / uncheck -------------------------------------------------------------


def test_checking_a_step_updates_progress(
    logged_in: TestClient, db_session, clock: FakeClock
):
    space = make_space(db_session)
    task = make_task(db_session, space, status="in_progress")
    big = make_step(db_session, task, "Authorization", 3)
    make_step(db_session, task, "Poster", 1)

    body = _check(logged_in, big)

    assert body["step"]["done"] is True
    assert _ts(body["step"]["done_at"]) == clock.now_utc()
    assert body["task"]["progress"] == 75
    assert body["task"]["status"] == "in_progress"


def test_checking_the_first_step_moves_todo_to_in_progress(
    logged_in: TestClient, db_session
):
    space = make_space(db_session)
    task = make_task(db_session, space)
    first = make_step(db_session, task, "A")
    make_step(db_session, task, "B")

    assert _check(logged_in, first)["task"]["status"] == "in_progress"


def test_checking_the_first_step_keeps_waiting(logged_in: TestClient, db_session):
    space = make_space(db_session)
    task = make_task(db_session, space, status="waiting", waiting_on_text="Admin")
    first = make_step(db_session, task, "A")
    make_step(db_session, task, "B")

    body = _check(logged_in, first)
    assert body["task"]["status"] == "waiting"
    assert body["task"]["waiting_on_text"] == "Admin"


def test_checking_the_last_step_auto_completes(
    logged_in: TestClient, db_session, clock: FakeClock
):
    space = make_space(db_session)
    task = make_task(db_session, space, status="in_progress")
    make_step(db_session, task, "A", 3, done=True)
    last = make_step(db_session, task, "B", 1)

    body = _check(logged_in, last)

    assert body["task"]["status"] == "done"
    assert body["task"]["progress"] == 100
    assert _ts(body["task"]["completed_at"]) == clock.now_utc()


def test_checking_the_only_step_of_a_todo_task_completes_it(
    logged_in: TestClient, db_session
):
    space = make_space(db_session)
    task = make_task(db_session, space)
    only = make_step(db_session, task)
    assert _check(logged_in, only)["task"]["status"] == "done"


def test_auto_done_from_waiting_clears_waiting_fields(
    logged_in: TestClient, db_session
):
    space = make_space(db_session)
    task = make_task(db_session, space, status="waiting", waiting_on_text="LabLabee")
    last = make_step(db_session, task)

    body = _check(logged_in, last)

    assert body["task"]["status"] == "done"
    assert body["task"]["waiting_on_text"] is None


def test_unchecking_a_step_of_a_done_task_keeps_it_done(
    logged_in: TestClient, db_session
):
    space = make_space(db_session)
    task = make_task(db_session, space, status="done")
    step = make_step(db_session, task, done=True)
    make_step(db_session, task, "B", done=True)

    body = _check(logged_in, step, done=False)

    assert body["step"]["done"] is False
    assert body["step"]["done_at"] is None
    assert body["task"]["status"] == "done"
    assert body["task"]["progress"] == 100


def test_unchecking_then_rechecking_on_a_reopened_task_auto_completes_again(
    logged_in: TestClient, db_session
):
    space = make_space(db_session)
    task = make_task(db_session, space, status="in_progress")
    a = make_step(db_session, task, "A", done=True)
    b = make_step(db_session, task, "B", done=True)
    assert task.status == "in_progress"  # reopened earlier, all steps done

    _check(logged_in, a, done=False)
    body = _check(logged_in, a, done=True)

    assert body["task"]["status"] == "done"
    assert b is not None


def test_checking_an_already_checked_step_changes_nothing(
    logged_in: TestClient, db_session
):
    # Reopened task with every step done: re-sending done=true is not a transition.
    space = make_space(db_session)
    task = make_task(db_session, space, status="in_progress")
    step = make_step(db_session, task, done=True)

    body = _check(logged_in, step)
    assert body["task"]["status"] == "in_progress"


def test_editing_title_weight_and_due_date(logged_in: TestClient, db_session):
    space = make_space(db_session)
    task = make_task(db_session, space, status="in_progress")
    step = make_step(db_session, task, "A", 1, done=True)
    make_step(db_session, task, "B", 1)

    body = logged_in.patch(
        f"/api/steps/{step.id}",
        json={"title": "A2", "weight": 3, "due_date": "2026-12-20"},
    ).json()

    assert body["step"]["title"] == "A2"
    assert body["step"]["weight"] == 3
    assert body["step"]["due_date"] == "2026-12-20"
    assert body["task"]["progress"] == 75


def test_patch_step_rejects_nulls(logged_in: TestClient, db_session):
    space = make_space(db_session)
    step = make_step(db_session, make_task(db_session, space))
    for payload in ({"title": None}, {"done": None}, {"weight": None}):
        assert logged_in.patch(f"/api/steps/{step.id}", json=payload).status_code == 422


def test_unknown_step_is_404(logged_in: TestClient):
    response = logged_in.patch(f"/api/steps/{uuid.uuid4()}", json={"done": True})
    assert response.status_code == 404
    assert response.json() == {"detail": "Step not found"}


# --- Delete and reorder ----------------------------------------------------------


def test_deleting_the_last_open_step_does_not_auto_complete(
    logged_in: TestClient, db_session
):
    space = make_space(db_session)
    task = make_task(db_session, space, status="in_progress")
    make_step(db_session, task, "A", done=True)
    open_step = make_step(db_session, task, "B")

    response = logged_in.delete(f"/api/steps/{open_step.id}")

    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "in_progress"
    assert body["progress"] == 100
    assert body["steps_total"] == 1


def test_deleting_the_only_step_leaves_zero_progress(logged_in: TestClient, db_session):
    space = make_space(db_session)
    task = make_task(db_session, space, status="in_progress")
    step = make_step(db_session, task, done=True)

    body = logged_in.delete(f"/api/steps/{step.id}").json()
    assert body["progress"] == 0
    assert body["status"] == "in_progress"


def test_reorder_steps(logged_in: TestClient, db_session):
    space = make_space(db_session)
    task = make_task(db_session, space)
    a = make_step(db_session, task, "A", position=0)
    b = make_step(db_session, task, "B", position=1)

    response = logged_in.put(
        f"/api/tasks/{task.id}/steps/order", json={"ids": [str(b.id), str(a.id)]}
    )

    assert response.status_code == 200
    assert [s["title"] for s in response.json()["steps"]] == ["B", "A"]


def test_reorder_rejects_a_step_of_another_task(logged_in: TestClient, db_session):
    space = make_space(db_session)
    task = make_task(db_session, space, "One")
    other = make_task(db_session, space, "Two")
    mine = make_step(db_session, task)
    foreign = make_step(db_session, other)

    response = logged_in.put(
        f"/api/tasks/{task.id}/steps/order",
        json={"ids": [str(foreign.id), str(mine.id)]},
    )
    assert response.status_code == 422
