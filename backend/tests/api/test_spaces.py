"""Spaces: CRUD, palette, unique names, archive, order, delete-preview, delete."""

import uuid
from datetime import datetime

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import (
    Department,
    Event,
    Idea,
    Person,
    Pin,
    Space,
    Step,
    Task,
    person_spaces,
)
from tests.conftest import FakeClock
from tests.factories import (
    make_department,
    make_event,
    make_idea,
    make_person,
    make_pin,
    make_space,
    make_step,
    make_task,
)

PALETTE = [
    "slate",
    "blue",
    "sky",
    "cyan",
    "teal",
    "indigo",
    "violet",
    "purple",
    "fuchsia",
    "pink",
]


def _count(db: Session, model) -> int:
    return db.scalar(select(func.count()).select_from(model))


# --- Create ------------------------------------------------------------------


def test_create_space(logged_in: TestClient):
    response = logged_in.post(
        "/api/spaces", json={"name": "  Horizon  ", "color": "indigo", "icon": "🚀"}
    )

    assert response.status_code == 201
    body = response.json()
    assert body["name"] == "Horizon"  # trimmed
    assert body["color"] == "indigo"
    assert body["icon"] == "🚀"
    assert body["position"] == 0
    assert body["archived_at"] is None
    assert body["departments"] == []
    uuid.UUID(body["id"])


def test_new_spaces_go_to_the_end(logged_in: TestClient, db_session: Session):
    make_space(db_session, "Horizon", position=0)
    make_space(db_session, "Studies", position=4)

    response = logged_in.post(
        "/api/spaces", json={"name": "Career", "color": "teal", "icon": "💼"}
    )

    assert response.json()["position"] == 5


@pytest.mark.parametrize("color", PALETTE)
def test_every_palette_token_is_accepted(logged_in: TestClient, color: str):
    response = logged_in.post(
        "/api/spaces", json={"name": f"Space {color}", "color": color, "icon": "x"}
    )
    assert response.status_code == 201


@pytest.mark.parametrize("color", ["red", "green", "amber", "#ff0000", "Indigo", ""])
def test_colors_outside_the_palette_are_rejected(logged_in: TestClient, color: str):
    # Red, green and amber mean overdue / done / waiting: never a space color.
    response = logged_in.post(
        "/api/spaces", json={"name": "Horizon", "color": color, "icon": "x"}
    )
    assert response.status_code == 422


@pytest.mark.parametrize(
    "payload",
    [
        {"name": "", "color": "indigo", "icon": "x"},
        {"name": "   ", "color": "indigo", "icon": "x"},
        {"name": "x" * 81, "color": "indigo", "icon": "x"},
        {"name": "Horizon", "color": "indigo", "icon": ""},
        {"name": "Horizon", "color": "indigo"},
    ],
)
def test_invalid_space_payloads_are_422(logged_in: TestClient, payload):
    assert logged_in.post("/api/spaces", json=payload).status_code == 422


def test_space_names_are_unique_ignoring_case(
    logged_in: TestClient, db_session: Session
):
    make_space(db_session, "Horizon", archived=True)  # archived still counts

    response = logged_in.post(
        "/api/spaces", json={"name": "HORIZON", "color": "blue", "icon": "x"}
    )

    assert response.status_code == 409
    assert response.json() == {"detail": "A space with this name already exists"}


# --- Read --------------------------------------------------------------------


def test_list_is_ordered_and_hides_archived_spaces(
    logged_in: TestClient, db_session: Session
):
    make_space(db_session, "Studies", position=1)
    make_space(db_session, "Horizon", position=0)
    make_space(db_session, "Old club", position=2, archived=True)

    names = [s["name"] for s in logged_in.get("/api/spaces").json()]
    assert names == ["Horizon", "Studies"]

    response = logged_in.get("/api/spaces", params={"include_archived": True})
    assert [s["name"] for s in response.json()] == ["Horizon", "Studies", "Old club"]


def test_list_includes_departments_in_order(logged_in: TestClient, db_session: Session):
    space = make_space(db_session, "Yacine Academy")
    make_department(db_session, space, "Club", position=1)
    make_department(db_session, space, "Instagram", position=0)

    [body] = logged_in.get("/api/spaces").json()
    assert [d["name"] for d in body["departments"]] == ["Instagram", "Club"]


def test_get_space(logged_in: TestClient, db_session: Session):
    space = make_space(db_session, "Studies", color="sky", icon="📚")
    make_department(db_session, space, "AZ-104")

    response = logged_in.get(f"/api/spaces/{space.id}")

    assert response.status_code == 200
    body = response.json()
    assert body["name"] == "Studies"
    assert body["color"] == "sky"
    assert [d["name"] for d in body["departments"]] == ["AZ-104"]
    assert body["departments"][0]["space_id"] == str(space.id)


def test_archived_space_is_still_reachable_by_id(
    logged_in: TestClient, db_session: Session
):
    space = make_space(db_session, "Old club", archived=True)
    assert logged_in.get(f"/api/spaces/{space.id}").status_code == 200


def test_unknown_space_is_404(logged_in: TestClient):
    response = logged_in.get(f"/api/spaces/{uuid.uuid4()}")
    assert response.status_code == 404
    assert response.json() == {"detail": "Space not found"}


# --- Update ------------------------------------------------------------------


def test_patch_updates_only_the_given_fields(
    logged_in: TestClient, db_session: Session
):
    space = make_space(db_session, "Horizon", color="indigo", icon="🚀")

    response = logged_in.patch(f"/api/spaces/{space.id}", json={"name": "Horizon's"})

    assert response.status_code == 200
    assert response.json()["name"] == "Horizon's"
    assert response.json()["color"] == "indigo"
    assert response.json()["icon"] == "🚀"

    response = logged_in.patch(
        f"/api/spaces/{space.id}", json={"color": "violet", "icon": "sparkles"}
    )
    assert response.json()["color"] == "violet"
    assert response.json()["icon"] == "sparkles"
    assert response.json()["name"] == "Horizon's"


def test_rename_to_another_spaces_name_is_409(
    logged_in: TestClient, db_session: Session
):
    make_space(db_session, "Horizon")
    studies = make_space(db_session, "Studies")

    response = logged_in.patch(f"/api/spaces/{studies.id}", json={"name": "horizon"})
    assert response.status_code == 409


def test_changing_only_the_case_of_its_own_name_is_allowed(
    logged_in: TestClient, db_session: Session
):
    space = make_space(db_session, "horizon")
    response = logged_in.patch(f"/api/spaces/{space.id}", json={"name": "Horizon"})
    assert response.status_code == 200
    assert response.json()["name"] == "Horizon"


@pytest.mark.parametrize(
    "payload",
    [{"name": None}, {"color": None}, {"icon": None}, {"color": "red"}, {"name": ""}],
)
def test_patch_rejects_nulls_and_invalid_values(
    logged_in: TestClient, db_session: Session, payload
):
    space = make_space(db_session)
    assert logged_in.patch(f"/api/spaces/{space.id}", json=payload).status_code == 422


def test_patch_unknown_space_is_404(logged_in: TestClient):
    response = logged_in.patch(f"/api/spaces/{uuid.uuid4()}", json={"name": "X"})
    assert response.status_code == 404


# --- Archive -----------------------------------------------------------------


def test_archive_and_unarchive(
    logged_in: TestClient, db_session: Session, clock: FakeClock
):
    space = make_space(db_session)

    response = logged_in.post(f"/api/spaces/{space.id}/archive")
    assert response.status_code == 200
    archived_at = datetime.fromisoformat(response.json()["archived_at"])
    assert archived_at == clock.now_utc()
    assert logged_in.get("/api/spaces").json() == []

    response = logged_in.post(f"/api/spaces/{space.id}/unarchive")
    assert response.status_code == 200
    assert response.json()["archived_at"] is None
    assert len(logged_in.get("/api/spaces").json()) == 1


def test_archiving_twice_keeps_the_first_date(
    logged_in: TestClient, db_session: Session, clock: FakeClock
):
    space = make_space(db_session)
    first = logged_in.post(f"/api/spaces/{space.id}/archive").json()["archived_at"]
    clock.now_instant = clock.now_instant.replace(hour=18)

    second = logged_in.post(f"/api/spaces/{space.id}/archive").json()["archived_at"]

    assert second == first


def test_archive_keeps_all_data(logged_in: TestClient, db_session: Session):
    space = make_space(db_session)
    make_task(db_session, space)

    logged_in.post(f"/api/spaces/{space.id}/archive")

    db_session.expire_all()
    assert _count(db_session, Task) == 1


def test_archive_unknown_space_is_404(logged_in: TestClient):
    assert logged_in.post(f"/api/spaces/{uuid.uuid4()}/archive").status_code == 404
    assert logged_in.post(f"/api/spaces/{uuid.uuid4()}/unarchive").status_code == 404


# --- Order -------------------------------------------------------------------


def test_put_order_rewrites_positions(logged_in: TestClient, db_session: Session):
    a = make_space(db_session, "A", position=0)
    b = make_space(db_session, "B", position=1)
    c = make_space(db_session, "C", position=2)

    response = logged_in.put(
        "/api/spaces/order", json={"ids": [str(c.id), str(a.id), str(b.id)]}
    )

    assert response.status_code == 200
    assert [s["name"] for s in response.json()] == ["C", "A", "B"]
    assert [s["position"] for s in response.json()] == [0, 1, 2]
    assert [s["name"] for s in logged_in.get("/api/spaces").json()] == ["C", "A", "B"]


def test_order_keeps_unlisted_spaces_after_the_listed_ones(
    logged_in: TestClient, db_session: Session
):
    # The UI reorders the visible (active) spaces; archived ones stay behind them.
    a = make_space(db_session, "A", position=0)
    make_space(db_session, "Archived", position=1, archived=True)
    b = make_space(db_session, "B", position=2)

    logged_in.put("/api/spaces/order", json={"ids": [str(b.id), str(a.id)]})

    response = logged_in.get("/api/spaces", params={"include_archived": True})
    assert [s["name"] for s in response.json()] == ["B", "A", "Archived"]


def test_order_rejects_unknown_or_duplicate_ids(
    logged_in: TestClient, db_session: Session
):
    a = make_space(db_session, "A")

    unknown = logged_in.put(
        "/api/spaces/order", json={"ids": [str(a.id), str(uuid.uuid4())]}
    )
    duplicate = logged_in.put("/api/spaces/order", json={"ids": [str(a.id)] * 2})

    assert unknown.status_code == 422
    assert duplicate.status_code == 422


# --- Delete ------------------------------------------------------------------


def _populate(db: Session, space: Space) -> None:
    """2 tasks (one in a department), 3 steps, 1 idea, 2 pins, 1 event, 1 person."""
    department = make_department(db, space, "Events")
    task = make_task(db, space, "English Coffee", department=department)
    other_task = make_task(db, space, "LabLabee partnership")
    step = make_step(db, task, "Authorization", 3)
    make_step(db, task, "Room booking", 2)
    make_step(db, other_task, "Follow up", 1)
    make_idea(db, space, "Quiz night")
    make_pin(db, task=other_task)
    make_pin(db, step=step)
    make_event(db, space, "Committee meeting")
    make_person(db, "Alex Example", spaces=(space,))


def test_delete_preview_counts_what_will_be_deleted(
    logged_in: TestClient, db_session: Session
):
    space = make_space(db_session, "Horizon")
    _populate(db_session, space)
    other = make_space(db_session, "Studies")
    make_task(db_session, other, "AZ-104 study")
    make_idea(db_session, None, "Global idea")

    response = logged_in.get(f"/api/spaces/{space.id}/delete-preview")

    assert response.status_code == 200
    assert response.json() == {
        "tasks": 2,
        "steps": 3,
        "ideas": 1,
        "departments": 1,
        "events_unlinked": 1,
        "people_unlinked": 1,
    }


def test_delete_preview_unknown_space_is_404(logged_in: TestClient):
    response = logged_in.get(f"/api/spaces/{uuid.uuid4()}/delete-preview")
    assert response.status_code == 404


def test_delete_space_cascades_but_keeps_events_and_people(
    logged_in: TestClient, db_session: Session
):
    space = make_space(db_session, "Horizon")
    _populate(db_session, space)
    other = make_space(db_session, "Studies")
    kept_task = make_task(db_session, other, "AZ-104 study")

    response = logged_in.delete(f"/api/spaces/{space.id}")

    assert response.status_code == 204
    db_session.expire_all()
    assert db_session.scalars(select(Space.name)).all() == ["Studies"]
    assert _count(db_session, Department) == 0
    assert db_session.scalars(select(Task.id)).all() == [kept_task.id]
    assert _count(db_session, Step) == 0
    assert _count(db_session, Idea) == 0
    assert _count(db_session, Pin) == 0
    # Events stay, unlinked. People stay, only the link goes.
    [event] = db_session.scalars(select(Event)).all()
    assert event.space_id is None
    assert _count(db_session, Person) == 1
    assert _count(db_session, person_spaces) == 0


def test_delete_unknown_space_is_404(logged_in: TestClient):
    assert logged_in.delete(f"/api/spaces/{uuid.uuid4()}").status_code == 404
