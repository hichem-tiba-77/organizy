"""Events: one-off timed events with optional space and people links."""

import uuid
from datetime import date, time

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models import Event, Person
from tests.factories import make_event, make_person, make_space


def test_create_event(logged_in: TestClient, db_session):
    space = make_space(db_session)
    person = make_person(db_session)

    response = logged_in.post(
        "/api/events",
        json={
            "title": " Committee meeting ",
            "date": "2026-12-12",
            "start_time": "14:00",
            "end_time": "15:30",
            "location": "Room B12",
            "notes": "Bring the budget",
            "space_id": str(space.id),
            "person_ids": [str(person.id)],
        },
    )

    assert response.status_code == 201
    body = response.json()
    assert body["title"] == "Committee meeting"
    assert body["start_time"] == "14:00:00"
    assert body["end_time"] == "15:30:00"
    assert body["space_id"] == str(space.id)
    assert body["person_ids"] == [str(person.id)]


def test_minimal_event(logged_in: TestClient):
    response = logged_in.post(
        "/api/events",
        json={"title": "Call", "date": "2026-12-12", "start_time": "09:00"},
    )
    assert response.status_code == 201
    body = response.json()
    assert body["end_time"] is None
    assert body["space_id"] is None
    assert body["person_ids"] == []


@pytest.mark.parametrize(
    "payload",
    [
        {"title": "", "date": "2026-12-12", "start_time": "09:00"},
        {"title": "X", "date": "2026-12-12"},  # start time is required
        {
            "title": "X",
            "date": "2026-12-12",
            "start_time": "10:00",
            "end_time": "09:00",
        },
        {"title": "X", "date": "2026-12-12", "start_time": "25:00"},
    ],
)
def test_invalid_events_are_422(logged_in: TestClient, payload):
    assert logged_in.post("/api/events", json=payload).status_code == 422


def test_unknown_space_or_person(logged_in: TestClient):
    base = {"title": "X", "date": "2026-12-12", "start_time": "09:00"}
    space = logged_in.post("/api/events", json={**base, "space_id": str(uuid.uuid4())})
    person = logged_in.post(
        "/api/events", json={**base, "person_ids": [str(uuid.uuid4())]}
    )
    assert space.status_code == 404
    assert person.status_code == 422
    assert person.json() == {"detail": "Person not found"}


def test_list_filters_and_order(logged_in: TestClient, db_session):
    horizon = make_space(db_session, "Horizon")
    person = make_person(db_session)
    late = make_event(
        db_session, horizon, "Late", on=date(2026, 12, 12), start=time(18, 0)
    )
    make_event(db_session, None, "Early", on=date(2026, 12, 12), start=time(8, 0))
    make_event(db_session, horizon, "Next week", on=date(2026, 12, 19))
    late.people.append(db_session.get(Person, person.id))
    db_session.flush()

    def titles(**params):
        response = logged_in.get("/api/events", params=params)
        assert response.status_code == 200
        return [e["title"] for e in response.json()]

    assert titles() == ["Early", "Late", "Next week"]
    assert titles(**{"from": "2026-12-13"}) == ["Next week"]
    assert titles(to="2026-12-12") == ["Early", "Late"]
    assert titles(space_id=str(horizon.id)) == ["Late", "Next week"]
    assert titles(person_id=str(person.id)) == ["Late"]


def test_get_patch_and_delete(logged_in: TestClient, db_session: Session):
    space = make_space(db_session)
    event = make_event(db_session, space, "Meeting")
    event_id = event.id

    assert logged_in.get(f"/api/events/{event_id}").json()["title"] == "Meeting"

    body = logged_in.patch(
        f"/api/events/{event_id}",
        json={"title": "Board meeting", "space_id": None, "location": "Hall"},
    ).json()
    assert body["title"] == "Board meeting"
    assert body["space_id"] is None
    assert body["location"] == "Hall"

    assert logged_in.delete(f"/api/events/{event_id}").status_code == 204
    db_session.expire_all()
    assert db_session.get(Event, event_id) is None
    assert logged_in.get(f"/api/events/{event_id}").status_code == 404


def test_patch_rejects_end_before_start(logged_in: TestClient, db_session):
    event = make_event(db_session, None, start=time(14, 0))
    response = logged_in.patch(f"/api/events/{event.id}", json={"end_time": "13:00"})
    assert response.status_code == 422


def test_patch_rejects_null_required_fields(logged_in: TestClient, db_session):
    event = make_event(db_session, None)
    for payload in ({"title": None}, {"date": None}, {"start_time": None}):
        assert (
            logged_in.patch(f"/api/events/{event.id}", json=payload).status_code == 422
        )


def test_replace_people(logged_in: TestClient, db_session):
    event = make_event(db_session, None)
    a = make_person(db_session, "Alex Example")
    b = make_person(db_session, "Bea Example")

    first = logged_in.put(
        f"/api/events/{event.id}/people", json={"person_ids": [str(a.id), str(b.id)]}
    )
    assert sorted(first.json()["person_ids"]) == sorted([str(a.id), str(b.id)])

    second = logged_in.put(
        f"/api/events/{event.id}/people", json={"person_ids": [str(b.id)]}
    )
    assert second.json()["person_ids"] == [str(b.id)]


def test_unknown_event_is_404(logged_in: TestClient):
    response = logged_in.get(f"/api/events/{uuid.uuid4()}")
    assert response.status_code == 404
    assert response.json() == {"detail": "Event not found"}
