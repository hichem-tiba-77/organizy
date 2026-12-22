"""Offline changes (decision 41): the phone picks the id of what it creates, so
sending the same create again (its answer was lost) never makes a second row.
"""

import uuid

import pytest


@pytest.fixture
def space(logged_in):
    body = {"name": "Studies", "color": "blue", "icon": "📚"}
    return logged_in.post("/api/spaces", json=body, headers=ORIGIN).json()


ORIGIN = {"Origin": "http://localhost:3000"}


@pytest.fixture
def post(logged_in):
    def _post(path: str, body: dict, expected: int = 201):
        response = logged_in.post(path, json=body, headers=ORIGIN)
        assert response.status_code == expected, response.text
        return response.json()

    return _post


@pytest.fixture
def cases(post, space):
    """For each create route: (path, body, where the new id is in the answer)."""
    task = post("/api/tasks", {"space_id": space["id"], "title": "Read chapter 1"})
    person = post("/api/people", {"full_name": "Rania Example"})
    idea = post("/api/ideas", {"text": "Start a reading club"})
    top = lambda out: out["id"]  # noqa: E731
    return {
        "task": ("/api/tasks", {"space_id": space["id"], "title": "Lab"}, top),
        "step": (
            f"/api/tasks/{task['id']}/steps",
            {"title": "Page 1"},
            lambda out: out["step"]["id"],
        ),
        "idea": ("/api/ideas", {"text": "A podcast"}, top),
        "pin": ("/api/pins", {"date": "2026-12-10", "task_id": task["id"]}, top),
        "event": (
            "/api/events",
            {"title": "Exam", "date": "2026-12-11", "start_time": "09:00"},
            top,
        ),
        "person": ("/api/people", {"full_name": "Sam Example"}, top),
        "note": (f"/api/people/{person['id']}/notes", {"text": "Likes tea"}, top),
        "log": (f"/api/people/{person['id']}/logs", {"text": "Called"}, top),
        "space": ("/api/spaces", {"name": "Club", "color": "teal", "icon": "🎯"}, top),
        "department": (f"/api/spaces/{space['id']}/departments", {"name": "Labs"}, top),
        "converted": (
            f"/api/ideas/{idea['id']}/convert",
            {"space_id": space["id"]},
            lambda out: out["task"]["id"],
        ),
    }


KINDS = [
    "task",
    "step",
    "idea",
    "pin",
    "event",
    "person",
    "note",
    "log",
    "space",
    "department",
    "converted",
]


@pytest.mark.parametrize("kind", KINDS)
def test_the_client_picks_the_id(cases, post, kind):
    path, body, id_of = cases[kind]
    mine = str(uuid.uuid4())
    assert id_of(post(path, {**body, "id": mine})) == mine


@pytest.mark.parametrize("kind", KINDS)
def test_the_same_create_again_returns_the_first_one(cases, post, kind):
    path, body, id_of = cases[kind]
    body = {**body, "id": str(uuid.uuid4())}
    first = post(path, body)
    again = post(path, body)
    assert id_of(again) == id_of(first)
    assert again == first


@pytest.mark.parametrize("kind", KINDS)
def test_without_an_id_the_server_picks_one(cases, post, kind):
    path, body, id_of = cases[kind]
    assert uuid.UUID(id_of(post(path, body)))


def test_replayed_create_keeps_later_changes(logged_in, post, space):
    body = {"id": str(uuid.uuid4()), "space_id": space["id"], "title": "Lab"}
    post("/api/tasks", body)
    logged_in.patch(f"/api/tasks/{body['id']}", json={"title": "Lab 2"}, headers=ORIGIN)
    assert post("/api/tasks", body)["title"] == "Lab 2"
    assert len(logged_in.get("/api/tasks").json()) == 1


def test_replayed_step_doesnt_count_twice(logged_in, post, space):
    task = post("/api/tasks", {"space_id": space["id"], "title": "Lab"})
    step = {"id": str(uuid.uuid4()), "title": "Setup", "done": True}
    post(f"/api/tasks/{task['id']}/steps", step)
    out = post(f"/api/tasks/{task['id']}/steps", step)
    assert out["task"]["steps_total"] == 1


@pytest.mark.parametrize("kind", ["step", "note", "log"])
def test_an_id_used_under_another_parent_is_refused(cases, post, space, kind):
    path, body, _ = cases[kind]
    body = {**body, "id": str(uuid.uuid4())}
    post(path, body)
    if kind == "step":
        other = post("/api/tasks", {"space_id": space["id"], "title": "Other"})
        elsewhere = f"/api/tasks/{other['id']}/steps"
    else:
        other = post("/api/people", {"full_name": "Lina Example"})
        elsewhere = f"/api/people/{other['id']}/{path.rsplit('/', 1)[1]}"
    post(elsewhere, body, expected=409)


def test_a_department_id_used_in_another_space_is_refused(post, space):
    body = {"id": str(uuid.uuid4()), "name": "Labs"}
    post(f"/api/spaces/{space['id']}/departments", body)
    other = post("/api/spaces", {"name": "Club", "color": "teal", "icon": "🎯"})
    post(f"/api/spaces/{other['id']}/departments", body, expected=409)


def test_an_idea_is_still_converted_only_once(post, space):
    idea = post("/api/ideas", {"text": "A podcast"})
    path = f"/api/ideas/{idea['id']}/convert"
    post(path, {"space_id": space["id"], "id": str(uuid.uuid4())})
    post(path, {"space_id": space["id"], "id": str(uuid.uuid4())}, expected=409)
    post(path, {"space_id": space["id"]}, expected=409)
