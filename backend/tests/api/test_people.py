"""People: profile CRUD, birthdays, list filters/sorts, delete rules.

Fake people only (CLAUDE.md privacy rule): example.com emails, made-up names.
"""

import uuid
from datetime import date

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Event, Person, Task, person_spaces
from tests.factories import (
    make_event,
    make_person,
    make_space,
    make_task,
)


def _create(client: TestClient, **fields) -> dict:
    response = client.post("/api/people", json={"full_name": "Alex Example", **fields})
    assert response.status_code == 201, response.text
    return response.json()


# --- Create / read ---------------------------------------------------------------


def test_create_minimal_person(logged_in: TestClient):
    body = _create(logged_in, full_name="  Alex Example ")

    assert body["full_name"] == "Alex Example"
    assert body["nickname"] is None
    assert body["birthday"] is None
    assert body["photo_url"] is None
    assert body["contacts"] == []
    assert body["family"] == []
    assert body["jobs"] == []
    assert body["notes"] == []
    assert body["tags"] == []
    assert body["custom_fields"] == []
    assert body["space_ids"] == []
    assert body["contact_logs"] == []
    assert body["last_contacted"] is None
    assert body["tasks"] == []
    assert body["events"] == []


def test_create_full_profile_in_one_request(logged_in: TestClient, db_session):
    space = make_space(db_session)

    body = _create(
        logged_in,
        nickname="Lex",
        birthday={"day": 12, "month": 12, "year": 2000},
        notes="Met at the robotics workshop",
        contacts=[
            {"kind": "email", "label": "work", "value": "alex@example.com"},
            {"kind": "phone", "value": "0555 12 34 56", "is_main": True},
        ],
        family=[{"name": "Sam Example", "relation": "brother"}],
        tags=[
            {"kind": "hobby", "value": "Chess"},
            {"kind": "like", "value": "Couscous"},
            {"kind": "dislike", "value": "Olives"},
        ],
        custom_fields=[{"label": "Study year", "value": "3rd"}],
        space_ids=[str(space.id)],
    )

    assert body["nickname"] == "Lex"
    # The FakeClock's today is 2026-12-10: next birthday in 2 days, turning 26.
    assert body["birthday"] == {
        "day": 12,
        "month": 12,
        "year": 2000,
        "next": "2026-12-12",
        "age_next": 26,
    }
    email, phone = body["contacts"]
    assert email["is_main"] is True  # first of its kind becomes main
    assert phone["value"] == "0555 12 34 56"
    assert phone["value_e164"] == "+213555123456"
    assert body["family"] == [
        {"name": "Sam Example", "relation": "brother", "note": None, "person_id": None}
    ]
    assert [n["text"] for n in body["notes"]] == ["Met at the robotics workshop"]
    assert {(t["kind"], t["value"]) for t in body["tags"]} == {
        ("hobby", "Chess"),
        ("like", "Couscous"),
        ("dislike", "Olives"),
    }
    assert body["custom_fields"] == [{"label": "Study year", "value": "3rd"}]
    assert body["space_ids"] == [str(space.id)]


@pytest.mark.parametrize(
    "birthday",
    [
        {"day": 30, "month": 2},
        {"day": 31, "month": 4},
        {"day": 29, "month": 2, "year": 2001},  # not a leap year
        {"day": 0, "month": 1},
        {"day": 1, "month": 13},
        {"day": 1, "month": 1, "year": 1800},
    ],
)
def test_invalid_birthdays_are_422(logged_in: TestClient, birthday):
    response = logged_in.post(
        "/api/people", json={"full_name": "X Example", "birthday": birthday}
    )
    assert response.status_code == 422


def test_feb_29_without_a_year_is_fine(logged_in: TestClient):
    body = _create(logged_in, birthday={"day": 29, "month": 2})
    # 2027 isn't a leap year: shown on Feb 28 (age unknown without a year).
    assert body["birthday"]["next"] == "2027-02-28"
    assert body["birthday"]["age_next"] is None


@pytest.mark.parametrize(
    "payload",
    [
        {"full_name": ""},
        {"full_name": "X", "contacts": [{"kind": "fax", "value": "1"}]},
        {"full_name": "X", "contacts": [{"kind": "email", "value": "not-an-email"}]},
        {"full_name": "X", "family": [{"name": "Y", "relation": "neighbour"}]},
        {"full_name": "X", "tags": [{"kind": "skill", "value": "Y"}]},
        {"full_name": "X", "space_ids": [str(uuid.uuid4())]},
    ],
)
def test_invalid_people_are_422(logged_in: TestClient, payload):
    assert logged_in.post("/api/people", json=payload).status_code == 422


def test_two_main_contacts_of_one_kind_are_422(logged_in: TestClient):
    response = logged_in.post(
        "/api/people",
        json={
            "full_name": "X Example",
            "contacts": [
                {"kind": "phone", "value": "0555123456", "is_main": True},
                {"kind": "phone", "value": "0666123456", "is_main": True},
            ],
        },
    )
    assert response.status_code == 422


def test_get_person_shows_linked_tasks_and_events(logged_in: TestClient, db_session):
    space = make_space(db_session)
    person = make_person(db_session)
    task = make_task(db_session, space, "Room booking")
    task.people.append(person)
    waiting = make_task(
        db_session,
        space,
        "Key",
        status="waiting",
        waiting_on_person_id=person.id,
    )
    event = make_event(db_session, space, "Meeting")
    event.people.append(person)
    make_task(db_session, space, "Unrelated")
    db_session.flush()

    body = logged_in.get(f"/api/people/{person.id}").json()

    assert sorted(t["title"] for t in body["tasks"]) == ["Key", "Room booking"]
    assert [e["id"] for e in body["events"]] == [str(event.id)]
    assert waiting is not None


def test_unknown_person_is_404(logged_in: TestClient):
    response = logged_in.get(f"/api/people/{uuid.uuid4()}")
    assert response.status_code == 404
    assert response.json() == {"detail": "Person not found"}


# --- Update ----------------------------------------------------------------------


def test_patch_basics(logged_in: TestClient):
    person = _create(logged_in, nickname="Lex", birthday={"day": 1, "month": 5})

    body = logged_in.patch(
        f"/api/people/{person['id']}",
        json={"full_name": "Alexandra Example", "nickname": None},
    ).json()

    assert body["full_name"] == "Alexandra Example"
    assert body["nickname"] is None
    assert body["birthday"]["day"] == 1  # untouched


def test_patch_birthday(logged_in: TestClient):
    person = _create(logged_in)
    url = f"/api/people/{person['id']}"

    body = logged_in.patch(url, json={"birthday": {"day": 3, "month": 1}}).json()
    assert body["birthday"]["next"] == "2027-01-03"

    cleared = logged_in.patch(url, json={"birthday": None}).json()
    assert cleared["birthday"] is None

    bad = logged_in.patch(url, json={"birthday": {"day": 31, "month": 6}})
    assert bad.status_code == 422


def test_patch_rejects_null_name(logged_in: TestClient):
    person = _create(logged_in)
    response = logged_in.patch(f"/api/people/{person['id']}", json={"full_name": None})
    assert response.status_code == 422


# --- Delete ------------------------------------------------------------------------


def test_delete_keeps_tasks_events_and_the_waiting_name(
    logged_in: TestClient, db_session: Session
):
    space = make_space(db_session)
    person = make_person(db_session, "Alex Example", spaces=(space,))
    linked = make_task(db_session, space, "Room booking")
    linked.people.append(person)
    waiting = make_task(
        db_session, space, "Key", status="waiting", waiting_on_person_id=person.id
    )
    event = make_event(db_session, space)
    event.people.append(person)
    db_session.flush()
    person_id = person.id

    assert logged_in.delete(f"/api/people/{person_id}").status_code == 204

    db_session.expire_all()
    assert db_session.get(Person, person_id) is None
    kept = db_session.get(Task, waiting.id)
    assert kept.waiting_on_person_id is None
    assert kept.waiting_on_text == "Alex Example"
    assert kept.status == "waiting"
    assert db_session.get(Task, linked.id).people == []
    assert db_session.get(Event, event.id).people == []
    assert db_session.scalar(select(person_spaces.c.person_id)) is None
    assert logged_in.delete(f"/api/people/{person_id}").status_code == 404


# --- List ----------------------------------------------------------------------------


def _names(client: TestClient, **params) -> list[str]:
    response = client.get("/api/people", params=params)
    assert response.status_code == 200, response.text
    return [p["full_name"] for p in response.json()]


def test_list_is_sorted_by_name_by_default(logged_in: TestClient, db_session):
    make_person(db_session, "Charlie Example")
    make_person(db_session, "alex Example")
    make_person(db_session, "Bea Example")
    assert _names(logged_in) == ["alex Example", "Bea Example", "Charlie Example"]


def test_search_by_name_or_nickname(logged_in: TestClient, db_session):
    make_person(db_session, "Alex Example", nickname="Lex")
    make_person(db_session, "Bea Sample")
    assert _names(logged_in, q="exam") == ["Alex Example"]
    assert _names(logged_in, q="LEX") == ["Alex Example"]
    assert _names(logged_in, q="sample") == ["Bea Sample"]


def test_filter_by_space_and_personal(logged_in: TestClient, db_session):
    horizon = make_space(db_session, "Horizon")
    make_person(db_session, "Club Member", spaces=(horizon,))
    make_person(db_session, "Family Friend")
    assert _names(logged_in, space_id=str(horizon.id)) == ["Club Member"]
    assert _names(logged_in, personal=True) == ["Family Friend"]


def test_filter_by_tag(logged_in: TestClient):
    _create(
        logged_in, full_name="Chess Fan", tags=[{"kind": "hobby", "value": "Chess"}]
    )
    _create(
        logged_in, full_name="Chess Hater", tags=[{"kind": "dislike", "value": "chess"}]
    )
    _create(logged_in, full_name="Nobody")

    assert _names(logged_in, tag="CHESS") == ["Chess Fan", "Chess Hater"]
    assert _names(logged_in, tag="chess", tag_kind="hobby") == ["Chess Fan"]


def test_sort_by_upcoming_birthday(logged_in: TestClient, db_session):
    make_person(db_session, "Later", birthday=(1, 3))
    make_person(db_session, "No birthday")
    make_person(db_session, "Soon", birthday=(12, 12))
    make_person(db_session, "Just passed", birthday=(9, 12))  # next one is 2027
    make_person(db_session, "Today", birthday=(10, 12))
    assert _names(logged_in, sort="birthday") == [
        "Today",
        "Soon",
        "Later",
        "Just passed",
        "No birthday",
    ]


def test_sort_by_last_contacted(logged_in: TestClient):
    old = _create(logged_in, full_name="Old contact")
    new = _create(logged_in, full_name="New contact")
    _create(logged_in, full_name="Never contacted")
    logged_in.post(
        f"/api/people/{old['id']}/logs", json={"date": "2026-10-01", "text": "Hi"}
    )
    logged_in.post(
        f"/api/people/{new['id']}/logs", json={"date": "2026-12-01", "text": "Hi"}
    )

    assert _names(logged_in, sort="last_contacted") == [
        "New contact",
        "Old contact",
        "Never contacted",
    ]


def test_list_cards_carry_the_essentials(logged_in: TestClient, db_session):
    space = make_space(db_session)
    person = _create(
        logged_in,
        birthday={"day": 12, "month": 12, "year": 2000},
        contacts=[
            {"kind": "phone", "value": "0555123456"},
            {"kind": "email", "value": "alex@example.com"},
        ],
        space_ids=[str(space.id)],
    )
    logged_in.post(
        f"/api/people/{person['id']}/logs", json={"date": "2026-12-01", "text": "Hi"}
    )

    [card] = logged_in.get("/api/people").json()

    assert card["main_phone"] == {"value": "0555123456", "e164": "+213555123456"}
    assert card["main_email"] == "alex@example.com"
    assert card["birthday"]["next"] == "2026-12-12"
    assert card["space_ids"] == [str(space.id)]
    assert card["last_contacted"] == "2026-12-01"
    assert "contacts" not in card  # cards stay light
    assert date.fromisoformat(card["birthday"]["next"])


def test_search_finds_people_by_tag(logged_in):
    person = logged_in.post(
        "/api/people",
        json={
            "full_name": "Rania Example",
            "tags": [{"kind": "like", "value": "Espresso"}],
        },
        headers={"Origin": "http://localhost:3000"},
    ).json()
    found = logged_in.get("/api/people", params={"q": "espres"}).json()
    assert [p["id"] for p in found] == [person["id"]]
