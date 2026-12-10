"""Ideas inbox: capture, archive, delete, convert into a task (decision 26)."""

import uuid

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models import Idea, Task
from tests.factories import make_department, make_idea, make_space


def test_capture_an_idea(logged_in: TestClient, db_session):
    space = make_space(db_session)

    response = logged_in.post(
        "/api/ideas", json={"text": " Quiz night ", "space_id": str(space.id)}
    )

    assert response.status_code == 201
    body = response.json()
    assert body["text"] == "Quiz night"
    assert body["space_id"] == str(space.id)
    assert body["status"] == "open"
    assert body["converted_task_id"] is None


def test_capture_without_a_space(logged_in: TestClient):
    response = logged_in.post("/api/ideas", json={"text": "Learn Rust"})
    assert response.status_code == 201
    assert response.json()["space_id"] is None


@pytest.mark.parametrize("text", ["", "   ", "x" * 5001])
def test_invalid_text_is_422(logged_in: TestClient, text):
    assert logged_in.post("/api/ideas", json={"text": text}).status_code == 422


def test_list_open_ideas_by_default(logged_in: TestClient, db_session: Session):
    horizon = make_space(db_session, "Horizon")
    archived_space = make_space(db_session, "Old club", archived=True)
    make_idea(db_session, horizon, "Space idea")
    make_idea(db_session, None, "Global idea")
    make_idea(db_session, archived_space, "Hidden idea")
    archived = make_idea(db_session, None, "Archived idea")
    archived.status = "archived"
    db_session.flush()

    def texts(**params):
        response = logged_in.get("/api/ideas", params=params)
        assert response.status_code == 200
        return sorted(i["text"] for i in response.json())

    assert texts() == ["Global idea", "Space idea"]
    assert texts(space_id=str(horizon.id)) == ["Space idea"]
    assert texts(inbox=True) == ["Global idea"]
    assert texts(status="archived") == ["Archived idea"]


def test_newest_ideas_first(logged_in: TestClient):
    for text in ("first", "second", "third"):
        logged_in.post("/api/ideas", json={"text": text})
    texts = [i["text"] for i in logged_in.get("/api/ideas").json()]
    assert texts == ["third", "second", "first"]


def test_edit_move_and_archive(logged_in: TestClient, db_session):
    space = make_space(db_session)
    idea = make_idea(db_session, None, "Draft")

    body = logged_in.patch(
        f"/api/ideas/{idea.id}", json={"text": "Better", "space_id": str(space.id)}
    ).json()
    assert body["text"] == "Better"
    assert body["space_id"] == str(space.id)

    archived = logged_in.patch(f"/api/ideas/{idea.id}", json={"status": "archived"})
    assert archived.json()["status"] == "archived"
    reopened = logged_in.patch(f"/api/ideas/{idea.id}", json={"status": "open"})
    assert reopened.json()["status"] == "open"


def test_status_converted_cannot_be_set_by_hand(logged_in: TestClient, db_session):
    idea = make_idea(db_session, None)
    response = logged_in.patch(f"/api/ideas/{idea.id}", json={"status": "converted"})
    assert response.status_code == 422


def test_delete_idea(logged_in: TestClient, db_session: Session):
    idea = make_idea(db_session, None)
    idea_id = idea.id
    assert logged_in.delete(f"/api/ideas/{idea_id}").status_code == 204
    db_session.expire_all()
    assert db_session.get(Idea, idea_id) is None
    assert logged_in.delete(f"/api/ideas/{idea_id}").status_code == 404


# --- Convert -------------------------------------------------------------------


def test_convert_an_idea_into_a_task(logged_in: TestClient, db_session: Session):
    space = make_space(db_session)
    department = make_department(db_session, space, "Events")
    idea = make_idea(db_session, None, "Quiz night with prizes")

    response = logged_in.post(
        f"/api/ideas/{idea.id}/convert",
        json={"space_id": str(space.id), "department_id": str(department.id)},
    )

    assert response.status_code == 201
    body = response.json()
    task = body["task"]
    assert task["title"] == "Quiz night with prizes"
    assert task["space_id"] == str(space.id)
    assert task["department_id"] == str(department.id)
    assert task["source_idea_id"] == str(idea.id)
    assert body["idea"]["status"] == "converted"
    assert body["idea"]["converted_task_id"] == task["id"]
    # It leaves the inbox.
    assert logged_in.get("/api/ideas").json() == []


def test_convert_with_a_custom_title_keeps_the_text_as_description(
    logged_in: TestClient, db_session
):
    space = make_space(db_session)
    idea = make_idea(db_session, space, "We could do a quiz night in January")

    task = logged_in.post(
        f"/api/ideas/{idea.id}/convert",
        json={"space_id": str(space.id), "title": "Quiz night"},
    ).json()["task"]

    assert task["title"] == "Quiz night"
    assert task["description"] == "We could do a quiz night in January"


def test_long_idea_text_gets_a_shortened_title(logged_in: TestClient, db_session):
    space = make_space(db_session)
    idea = make_idea(db_session, None, "First line\nSecond line with details")

    task = logged_in.post(
        f"/api/ideas/{idea.id}/convert", json={"space_id": str(space.id)}
    ).json()["task"]

    assert task["title"] == "First line"
    assert task["description"] == "First line\nSecond line with details"


def test_convert_twice_is_409(logged_in: TestClient, db_session):
    space = make_space(db_session)
    idea = make_idea(db_session, None)
    url = f"/api/ideas/{idea.id}/convert"
    logged_in.post(url, json={"space_id": str(space.id)})

    response = logged_in.post(url, json={"space_id": str(space.id)})
    assert response.status_code == 409
    assert response.json() == {"detail": "Idea already converted"}


def test_convert_with_a_foreign_department_is_422(logged_in: TestClient, db_session):
    space = make_space(db_session, "Horizon")
    other = make_space(db_session, "Studies")
    foreign = make_department(db_session, other, "TPs")
    idea = make_idea(db_session, None)

    response = logged_in.post(
        f"/api/ideas/{idea.id}/convert",
        json={"space_id": str(space.id), "department_id": str(foreign.id)},
    )
    assert response.status_code == 422
    db_session.expire_all()
    assert db_session.get(Idea, idea.id).status == "open"


def test_deleting_the_task_keeps_the_converted_idea(
    logged_in: TestClient, db_session: Session
):
    space = make_space(db_session)
    idea = make_idea(db_session, None)
    task_id = logged_in.post(
        f"/api/ideas/{idea.id}/convert", json={"space_id": str(space.id)}
    ).json()["task"]["id"]

    logged_in.delete(f"/api/tasks/{task_id}")

    db_session.expire_all()
    kept = db_session.get(Idea, idea.id)
    assert kept.status == "converted"
    assert kept.converted_task_id is None
    assert db_session.get(Task, uuid.UUID(task_id)) is None


def test_unknown_idea_is_404(logged_in: TestClient):
    response = logged_in.patch(f"/api/ideas/{uuid.uuid4()}", json={"text": "X"})
    assert response.status_code == 404
    assert response.json() == {"detail": "Idea not found"}
