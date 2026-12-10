"""Departments: add / rename / reorder / delete (tasks move to "No department")."""

import uuid

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Department, Task
from tests.factories import make_department, make_space, make_task


def test_a_space_can_have_zero_departments(logged_in: TestClient, db_session):
    space = make_space(db_session, "Career")
    assert logged_in.get(f"/api/spaces/{space.id}").json()["departments"] == []


def test_create_department(logged_in: TestClient, db_session: Session):
    space = make_space(db_session, "Yacine Academy")

    response = logged_in.post(
        f"/api/spaces/{space.id}/departments", json={"name": " Instagram "}
    )

    assert response.status_code == 201
    body = response.json()
    assert body["name"] == "Instagram"
    assert body["space_id"] == str(space.id)
    assert body["position"] == 0
    uuid.UUID(body["id"])


def test_new_departments_go_to_the_end(logged_in: TestClient, db_session: Session):
    space = make_space(db_session, "Yacine Academy")
    make_department(db_session, space, "Instagram", position=3)

    response = logged_in.post(
        f"/api/spaces/{space.id}/departments", json={"name": "Club"}
    )

    assert response.json()["position"] == 4


def test_create_department_in_unknown_space_is_404(logged_in: TestClient):
    response = logged_in.post(
        f"/api/spaces/{uuid.uuid4()}/departments", json={"name": "Club"}
    )
    assert response.status_code == 404
    assert response.json() == {"detail": "Space not found"}


@pytest.mark.parametrize("name", ["", "   ", "x" * 81])
def test_invalid_department_names_are_422(logged_in: TestClient, db_session, name):
    space = make_space(db_session)
    response = logged_in.post(
        f"/api/spaces/{space.id}/departments", json={"name": name}
    )
    assert response.status_code == 422


def test_department_names_are_unique_per_space_ignoring_case(
    logged_in: TestClient, db_session: Session
):
    space = make_space(db_session, "Yacine Academy")
    other = make_space(db_session, "Horizon")
    make_department(db_session, space, "Club")

    duplicate = logged_in.post(
        f"/api/spaces/{space.id}/departments", json={"name": "CLUB"}
    )
    elsewhere = logged_in.post(
        f"/api/spaces/{other.id}/departments", json={"name": "Club"}
    )

    assert duplicate.status_code == 409
    assert duplicate.json() == {
        "detail": "A department with this name already exists in this space"
    }
    assert elsewhere.status_code == 201


def test_rename_department(logged_in: TestClient, db_session: Session):
    space = make_space(db_session)
    department = make_department(db_session, space, "Events")

    response = logged_in.patch(
        f"/api/departments/{department.id}", json={"name": "Events & talks"}
    )

    assert response.status_code == 200
    assert response.json()["name"] == "Events & talks"


def test_rename_department_to_a_sibling_name_is_409(
    logged_in: TestClient, db_session: Session
):
    space = make_space(db_session)
    make_department(db_session, space, "Events")
    design = make_department(db_session, space, "Design")

    response = logged_in.patch(f"/api/departments/{design.id}", json={"name": "events"})
    assert response.status_code == 409


def test_rename_department_case_only_is_allowed(logged_in: TestClient, db_session):
    space = make_space(db_session)
    department = make_department(db_session, space, "events")
    response = logged_in.patch(
        f"/api/departments/{department.id}", json={"name": "Events"}
    )
    assert response.status_code == 200


def test_patch_department_rejects_null_name(logged_in: TestClient, db_session):
    space = make_space(db_session)
    department = make_department(db_session, space)
    response = logged_in.patch(f"/api/departments/{department.id}", json={"name": None})
    assert response.status_code == 422


def test_unknown_department_is_404(logged_in: TestClient):
    response = logged_in.patch(f"/api/departments/{uuid.uuid4()}", json={"name": "X"})
    assert response.status_code == 404
    assert response.json() == {"detail": "Department not found"}
    assert logged_in.delete(f"/api/departments/{uuid.uuid4()}").status_code == 404


def test_deleting_a_department_moves_its_tasks_to_no_department(
    logged_in: TestClient, db_session: Session
):
    space = make_space(db_session, "Yacine Academy")
    instagram = make_department(db_session, space, "Instagram")
    club = make_department(db_session, space, "Club")
    moved = make_task(db_session, space, "Reel script", department=instagram)
    untouched = make_task(db_session, space, "Club meeting", department=club)

    response = logged_in.delete(f"/api/departments/{instagram.id}")

    assert response.status_code == 204
    db_session.expire_all()
    assert db_session.scalars(select(Department.name)).all() == ["Club"]
    moved = db_session.get(Task, moved.id)
    assert moved is not None  # never deleted
    assert moved.department_id is None  # "No department"
    assert moved.space_id == space.id  # same space
    assert db_session.get(Task, untouched.id).department_id == club.id


def test_reorder_departments(logged_in: TestClient, db_session: Session):
    space = make_space(db_session)
    a = make_department(db_session, space, "A", position=0)
    b = make_department(db_session, space, "B", position=1)
    c = make_department(db_session, space, "C", position=2)

    response = logged_in.put(
        f"/api/spaces/{space.id}/departments/order",
        json={"ids": [str(b.id), str(c.id), str(a.id)]},
    )

    assert response.status_code == 200
    assert [d["name"] for d in response.json()] == ["B", "C", "A"]
    space_body = logged_in.get(f"/api/spaces/{space.id}").json()
    assert [d["name"] for d in space_body["departments"]] == ["B", "C", "A"]
    assert [d["position"] for d in space_body["departments"]] == [0, 1, 2]


def test_reorder_rejects_a_department_from_another_space(
    logged_in: TestClient, db_session: Session
):
    space = make_space(db_session, "Horizon")
    other = make_space(db_session, "Studies")
    mine = make_department(db_session, space, "Events")
    foreign = make_department(db_session, other, "AZ-104")

    response = logged_in.put(
        f"/api/spaces/{space.id}/departments/order",
        json={"ids": [str(foreign.id), str(mine.id)]},
    )

    assert response.status_code == 422


def test_reorder_departments_of_unknown_space_is_404(logged_in: TestClient):
    response = logged_in.put(
        f"/api/spaces/{uuid.uuid4()}/departments/order", json={"ids": []}
    )
    assert response.status_code == 404
