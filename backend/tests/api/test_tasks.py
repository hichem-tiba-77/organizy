"""Tasks: CRUD, status rules (done / reopen / waiting), move, order, filters."""

import uuid
from datetime import date, datetime

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Pin, Step, Task
from tests.conftest import FakeClock
from tests.factories import (
    make_department,
    make_person,
    make_pin,
    make_space,
    make_step,
    make_task,
)


def _ts(value: str | None) -> datetime | None:
    return datetime.fromisoformat(value) if value else None


# --- Create ------------------------------------------------------------------


def test_create_task_with_defaults(logged_in: TestClient, db_session: Session):
    space = make_space(db_session)

    response = logged_in.post(
        "/api/tasks", json={"space_id": str(space.id), "title": "  English Coffee "}
    )

    assert response.status_code == 201
    body = response.json()
    assert body["title"] == "English Coffee"
    assert body["space_id"] == str(space.id)
    assert body["department_id"] is None
    assert body["priority"] == "medium"
    assert body["status"] == "todo"
    assert body["progress"] == 0
    assert body["completed_at"] is None
    assert body["steps_total"] == 0
    assert body["steps_done"] == 0
    assert body["is_recurring"] is False


def test_create_task_in_a_department_with_all_fields(
    logged_in: TestClient, db_session: Session
):
    space = make_space(db_session)
    department = make_department(db_session, space, "Events")

    response = logged_in.post(
        "/api/tasks",
        json={
            "space_id": str(space.id),
            "department_id": str(department.id),
            "title": "English Coffee",
            "description": "Monthly event",
            "due_date": "2026-12-03",
            "priority": "high",
        },
    )

    assert response.status_code == 201
    body = response.json()
    assert body["department_id"] == str(department.id)
    assert body["description"] == "Monthly event"
    assert body["due_date"] == "2026-12-03"
    assert body["priority"] == "high"


def test_new_tasks_go_to_the_end_of_their_group(
    logged_in: TestClient, db_session: Session
):
    space = make_space(db_session)
    make_task(db_session, space, "First", position=7)

    response = logged_in.post(
        "/api/tasks", json={"space_id": str(space.id), "title": "Second"}
    )
    assert response.json()["position"] == 8


def test_create_task_with_a_department_of_another_space_is_422(
    logged_in: TestClient, db_session: Session
):
    space = make_space(db_session, "Horizon")
    other = make_space(db_session, "Studies")
    foreign = make_department(db_session, other, "AZ-104")

    response = logged_in.post(
        "/api/tasks",
        json={
            "space_id": str(space.id),
            "department_id": str(foreign.id),
            "title": "X",
        },
    )
    assert response.status_code == 422
    assert response.json() == {"detail": "Department not found in this space"}


def test_create_task_in_unknown_space_is_404(logged_in: TestClient):
    response = logged_in.post(
        "/api/tasks", json={"space_id": str(uuid.uuid4()), "title": "X"}
    )
    assert response.status_code == 404


@pytest.mark.parametrize(
    "extra",
    [
        {"title": ""},
        {"priority": "urgent"},
        {"status": "blocked"},
        {"progress": 50},  # never accepted from the client
    ],
)
def test_invalid_task_payloads_are_422(logged_in: TestClient, db_session, extra):
    space = make_space(db_session)
    payload = {"space_id": str(space.id), "title": "X", **extra}
    assert logged_in.post("/api/tasks", json=payload).status_code == 422


def test_create_waiting_task_on_free_text(logged_in: TestClient, db_session):
    space = make_space(db_session)

    response = logged_in.post(
        "/api/tasks",
        json={
            "space_id": str(space.id),
            "title": "LabLabee partnership",
            "status": "waiting",
            "waiting_on_text": "LabLabee",
            "nudge_on": "2026-12-13",
        },
    )

    assert response.status_code == 201
    body = response.json()
    assert body["status"] == "waiting"
    assert body["waiting_on_text"] == "LabLabee"
    assert body["waiting_on_person_id"] is None
    assert body["nudge_on"] == "2026-12-13"


def test_create_waiting_task_on_a_person(logged_in: TestClient, db_session):
    space = make_space(db_session)
    person = make_person(db_session)

    response = logged_in.post(
        "/api/tasks",
        json={
            "space_id": str(space.id),
            "title": "Get the room key",
            "status": "waiting",
            "waiting_on_person_id": str(person.id),
        },
    )

    assert response.status_code == 201
    assert response.json()["waiting_on_person_id"] == str(person.id)


@pytest.mark.parametrize(
    "fields",
    [
        {"status": "todo", "waiting_on_text": "LabLabee"},
        {"status": "todo", "nudge_on": "2026-12-13"},
        {"status": "waiting", "waiting_on_text": "X", "waiting_on_person_id": "P"},
        {"status": "waiting", "waiting_on_person_id": str(uuid.uuid4())},
    ],
)
def test_invalid_waiting_combinations_are_422(
    logged_in: TestClient, db_session, fields
):
    space = make_space(db_session)
    person = make_person(db_session)
    if fields.get("waiting_on_person_id") == "P":
        fields = {**fields, "waiting_on_person_id": str(person.id)}
    payload = {"space_id": str(space.id), "title": "X", **fields}
    assert logged_in.post("/api/tasks", json=payload).status_code == 422


def test_creating_a_done_task_sets_completed_at(
    logged_in: TestClient, db_session, clock: FakeClock
):
    space = make_space(db_session)
    response = logged_in.post(
        "/api/tasks",
        json={"space_id": str(space.id), "title": "Old thing", "status": "done"},
    )
    assert _ts(response.json()["completed_at"]) == clock.now_utc()
    assert response.json()["progress"] == 100


# --- Read --------------------------------------------------------------------


def test_get_task_includes_ordered_steps(logged_in: TestClient, db_session):
    space = make_space(db_session)
    task = make_task(db_session, space)
    make_step(db_session, task, "Poster", 1, position=1)
    make_step(db_session, task, "Authorization", 3, done=True, position=0)

    response = logged_in.get(f"/api/tasks/{task.id}")

    assert response.status_code == 200
    body = response.json()
    assert [s["title"] for s in body["steps"]] == ["Authorization", "Poster"]
    assert body["progress"] == 75
    assert body["steps_total"] == 2
    assert body["steps_done"] == 1


def test_unknown_task_is_404(logged_in: TestClient):
    response = logged_in.get(f"/api/tasks/{uuid.uuid4()}")
    assert response.status_code == 404
    assert response.json() == {"detail": "Task not found"}


def test_list_filters(logged_in: TestClient, db_session: Session):
    horizon = make_space(db_session, "Horizon")
    studies = make_space(db_session, "Studies")
    events = make_department(db_session, horizon, "Events")
    make_task(db_session, horizon, "A", department=events, due_date=date(2026, 12, 3))
    make_task(db_session, horizon, "B", status="waiting", waiting_on_text="X")
    make_task(db_session, studies, "C", due_date=date(2026, 12, 20), position=1)
    make_task(db_session, studies, "D", status="done", position=2)

    def titles(**params):
        response = logged_in.get("/api/tasks", params=params)
        assert response.status_code == 200
        return sorted(t["title"] for t in response.json())

    assert titles() == ["A", "B", "C", "D"]
    assert titles(space_id=str(horizon.id)) == ["A", "B"]
    assert titles(department_id=str(events.id)) == ["A"]
    assert titles(space_id=str(horizon.id), no_department=True) == ["B"]
    assert titles(status="waiting") == ["B"]
    assert titles(status=["todo", "done"]) == ["A", "C", "D"]
    assert titles(due_from="2026-12-01", due_to="2026-12-10") == ["A"]
    assert titles(due_from="2026-12-04") == ["C"]


def test_list_hides_tasks_of_archived_spaces(logged_in: TestClient, db_session):
    active = make_space(db_session, "Horizon")
    archived = make_space(db_session, "Old club", archived=True)
    make_task(db_session, active, "Visible")
    make_task(db_session, archived, "Hidden")

    titles = [t["title"] for t in logged_in.get("/api/tasks").json()]
    assert titles == ["Visible"]

    # Asking for that space explicitly still shows its tasks.
    response = logged_in.get("/api/tasks", params={"space_id": str(archived.id)})
    assert [t["title"] for t in response.json()] == ["Hidden"]


# --- Update ------------------------------------------------------------------


def test_patch_fields(logged_in: TestClient, db_session):
    space = make_space(db_session)
    task = make_task(db_session, space, due_date=date(2026, 12, 3))

    response = logged_in.patch(
        f"/api/tasks/{task.id}",
        json={"title": "English Coffee #2", "priority": "low", "due_date": None},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["title"] == "English Coffee #2"
    assert body["priority"] == "low"
    assert body["due_date"] is None


@pytest.mark.parametrize(
    "payload",
    [{"title": None}, {"priority": None}, {"status": None}, {"progress": 10}],
)
def test_patch_rejects_invalid_fields(logged_in: TestClient, db_session, payload):
    space = make_space(db_session)
    task = make_task(db_session, space)
    assert logged_in.patch(f"/api/tasks/{task.id}", json=payload).status_code == 422


def test_marking_done_manually_keeps_steps_and_shows_100(
    logged_in: TestClient, db_session: Session, clock: FakeClock
):
    space = make_space(db_session)
    task = make_task(db_session, space, status="in_progress")
    make_step(db_session, task, "Authorization", 3, done=True)
    open_step = make_step(db_session, task, "Poster", 1)

    response = logged_in.patch(f"/api/tasks/{task.id}", json={"status": "done"})

    body = response.json()
    assert body["status"] == "done"
    assert body["progress"] == 100
    assert _ts(body["completed_at"]) == clock.now_utc()
    db_session.expire_all()
    assert db_session.get(Step, open_step.id).done is False


def test_complete_endpoint(logged_in: TestClient, db_session, clock: FakeClock):
    space = make_space(db_session)
    task = make_task(db_session, space, status="waiting", waiting_on_text="X")

    response = logged_in.post(f"/api/tasks/{task.id}/complete")

    body = response.json()
    assert response.status_code == 200
    assert body["status"] == "done"
    assert _ts(body["completed_at"]) == clock.now_utc()
    assert body["waiting_on_text"] is None  # leaving waiting clears its fields


def test_complete_twice_keeps_the_first_completed_at(
    logged_in: TestClient, db_session, clock: FakeClock
):
    space = make_space(db_session)
    task = make_task(db_session, space)
    first = logged_in.post(f"/api/tasks/{task.id}/complete").json()["completed_at"]
    clock.now_instant = clock.now_instant.replace(hour=20)
    second = logged_in.post(f"/api/tasks/{task.id}/complete").json()["completed_at"]
    assert first == second


def test_reopen_goes_to_in_progress_when_a_step_is_done(
    logged_in: TestClient, db_session
):
    space = make_space(db_session)
    task = make_task(db_session, space, status="done")
    make_step(db_session, task, "A", 1, done=True)
    make_step(db_session, task, "B", 1)

    response = logged_in.post(f"/api/tasks/{task.id}/reopen")

    body = response.json()
    assert body["status"] == "in_progress"
    assert body["completed_at"] is None
    assert body["progress"] == 50  # back to the step-based value


def test_reopen_goes_to_todo_when_no_step_is_done(logged_in: TestClient, db_session):
    space = make_space(db_session)
    task = make_task(db_session, space, status="done")
    make_step(db_session, task, "A", 1)

    body = logged_in.post(f"/api/tasks/{task.id}/reopen").json()
    assert body["status"] == "todo"
    assert body["progress"] == 0


def test_reopening_a_fully_checked_task_stays_open(logged_in: TestClient, db_session):
    space = make_space(db_session)
    task = make_task(db_session, space, status="done")
    make_step(db_session, task, "A", 1, done=True)

    body = logged_in.post(f"/api/tasks/{task.id}/reopen").json()
    assert body["status"] == "in_progress"
    assert body["progress"] == 100
    # ...and it stays open on the next read (no continuous auto-done).
    assert logged_in.get(f"/api/tasks/{task.id}").json()["status"] == "in_progress"


def test_reopen_a_task_that_is_not_done_is_409(logged_in: TestClient, db_session):
    space = make_space(db_session)
    task = make_task(db_session, space)
    response = logged_in.post(f"/api/tasks/{task.id}/reopen")
    assert response.status_code == 409
    assert response.json() == {"detail": "Task is not done"}


def test_patch_status_away_from_done_clears_completed_at(
    logged_in: TestClient, db_session
):
    space = make_space(db_session)
    task = make_task(db_session, space, status="done")
    body = logged_in.patch(f"/api/tasks/{task.id}", json={"status": "todo"}).json()
    assert body["status"] == "todo"
    assert body["completed_at"] is None


def test_leaving_waiting_clears_the_waiting_fields(logged_in: TestClient, db_session):
    space = make_space(db_session)
    task = make_task(
        db_session,
        space,
        status="waiting",
        waiting_on_text="LabLabee",
        nudge_on=date(2026, 12, 13),
    )

    body = logged_in.patch(
        f"/api/tasks/{task.id}", json={"status": "in_progress"}
    ).json()

    assert body["status"] == "in_progress"
    assert body["waiting_on_text"] is None
    assert body["nudge_on"] is None


def test_switch_waiting_from_text_to_person(logged_in: TestClient, db_session):
    space = make_space(db_session)
    person = make_person(db_session)
    task = make_task(db_session, space, status="waiting", waiting_on_text="Admin")

    body = logged_in.patch(
        f"/api/tasks/{task.id}",
        json={"waiting_on_person_id": str(person.id), "waiting_on_text": None},
    ).json()

    assert body["waiting_on_person_id"] == str(person.id)
    assert body["waiting_on_text"] is None


def test_waiting_fields_on_a_non_waiting_task_are_422(
    logged_in: TestClient, db_session
):
    space = make_space(db_session)
    task = make_task(db_session, space)
    response = logged_in.patch(
        f"/api/tasks/{task.id}", json={"waiting_on_text": "LabLabee"}
    )
    assert response.status_code == 422


def test_set_waiting_with_its_fields_in_one_patch(logged_in: TestClient, db_session):
    space = make_space(db_session)
    task = make_task(db_session, space)
    body = logged_in.patch(
        f"/api/tasks/{task.id}",
        json={
            "status": "waiting",
            "waiting_on_text": "Metwork",
            "nudge_on": "2026-12-13",
        },
    ).json()
    assert body["status"] == "waiting"
    assert body["waiting_on_text"] == "Metwork"


# --- Move ----------------------------------------------------------------------


def test_move_to_another_department_in_the_same_space(
    logged_in: TestClient, db_session
):
    space = make_space(db_session)
    events = make_department(db_session, space, "Events")
    design = make_department(db_session, space, "Design", position=1)
    task = make_task(db_session, space, department=events)

    response = logged_in.post(
        f"/api/tasks/{task.id}/move",
        json={"space_id": str(space.id), "department_id": str(design.id)},
    )

    assert response.status_code == 200
    assert response.json()["department_id"] == str(design.id)


def test_move_to_another_space_resets_the_department(
    logged_in: TestClient, db_session: Session
):
    horizon = make_space(db_session, "Horizon")
    studies = make_space(db_session, "Studies")
    events = make_department(db_session, horizon, "Events")
    task = make_task(db_session, horizon, department=events)
    step = make_step(db_session, task)
    make_pin(db_session, task=task)

    response = logged_in.post(
        f"/api/tasks/{task.id}/move", json={"space_id": str(studies.id)}
    )

    body = response.json()
    assert body["space_id"] == str(studies.id)
    assert body["department_id"] is None
    db_session.expire_all()
    # Steps and pins travel with the task.
    assert db_session.get(Step, step.id).task_id == task.id
    assert db_session.scalar(select(Pin.task_id)) == task.id


def test_move_to_another_space_into_one_of_its_departments(
    logged_in: TestClient, db_session
):
    horizon = make_space(db_session, "Horizon")
    studies = make_space(db_session, "Studies")
    tps = make_department(db_session, studies, "TPs")
    task = make_task(db_session, horizon)

    body = logged_in.post(
        f"/api/tasks/{task.id}/move",
        json={"space_id": str(studies.id), "department_id": str(tps.id)},
    ).json()

    assert body["space_id"] == str(studies.id)
    assert body["department_id"] == str(tps.id)


def test_move_with_a_department_of_another_space_is_422(
    logged_in: TestClient, db_session
):
    horizon = make_space(db_session, "Horizon")
    studies = make_space(db_session, "Studies")
    events = make_department(db_session, horizon, "Events")
    task = make_task(db_session, horizon)

    response = logged_in.post(
        f"/api/tasks/{task.id}/move",
        json={"space_id": str(studies.id), "department_id": str(events.id)},
    )
    assert response.status_code == 422


def test_moved_task_goes_to_the_end_of_its_new_group(logged_in: TestClient, db_session):
    horizon = make_space(db_session, "Horizon")
    studies = make_space(db_session, "Studies")
    make_task(db_session, studies, "Existing", position=4)
    task = make_task(db_session, horizon)

    body = logged_in.post(
        f"/api/tasks/{task.id}/move", json={"space_id": str(studies.id)}
    ).json()
    assert body["position"] == 5


# --- Order and delete ----------------------------------------------------------


def test_reorder_tasks_in_a_group(logged_in: TestClient, db_session):
    space = make_space(db_session)
    a = make_task(db_session, space, "A", position=0)
    b = make_task(db_session, space, "B", position=1)
    c = make_task(db_session, space, "C", position=2)

    response = logged_in.put(
        "/api/tasks/order",
        json={
            "space_id": str(space.id),
            "department_id": None,
            "ids": [str(c.id), str(a.id), str(b.id)],
        },
    )

    assert response.status_code == 200
    assert [t["title"] for t in response.json()] == ["C", "A", "B"]
    assert [t["position"] for t in response.json()] == [0, 1, 2]


def test_reorder_rejects_a_task_from_another_group(logged_in: TestClient, db_session):
    space = make_space(db_session)
    events = make_department(db_session, space, "Events")
    in_group = make_task(db_session, space, "A")
    elsewhere = make_task(db_session, space, "B", department=events)

    response = logged_in.put(
        "/api/tasks/order",
        json={
            "space_id": str(space.id),
            "department_id": None,
            "ids": [str(elsewhere.id), str(in_group.id)],
        },
    )
    assert response.status_code == 422


def test_delete_task_removes_steps_and_pins(logged_in: TestClient, db_session):
    space = make_space(db_session)
    task = make_task(db_session, space)
    step = make_step(db_session, task)
    make_pin(db_session, step=step)
    task_id = task.id

    assert logged_in.delete(f"/api/tasks/{task_id}").status_code == 204

    db_session.expire_all()
    assert db_session.scalar(select(Task.id)) is None
    assert db_session.scalar(select(Step.id)) is None
    assert db_session.scalar(select(Pin.id)) is None
    assert logged_in.delete(f"/api/tasks/{task_id}").status_code == 404
