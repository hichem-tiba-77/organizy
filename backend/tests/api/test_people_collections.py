"""People's small collections (whole-list replace), contact log, tag autocomplete,
and task <-> people links."""

import uuid

import pytest
from fastapi.testclient import TestClient

from tests.factories import make_person, make_space, make_task


@pytest.fixture
def person(logged_in: TestClient) -> dict:
    response = logged_in.post("/api/people", json={"full_name": "Alex Example"})
    return response.json()


def _put(client: TestClient, person: dict, what: str, payload) -> dict:
    response = client.put(f"/api/people/{person['id']}/{what}", json=payload)
    assert response.status_code == 200, response.text
    return response.json()


# --- Contacts ----------------------------------------------------------------------


def test_replace_contacts_keeps_order_and_one_main_per_kind(
    logged_in: TestClient, person
):
    body = _put(
        logged_in,
        person,
        "contacts",
        {
            "contacts": [
                {"kind": "phone", "label": "personal", "value": "0555 12 34 56"},
                {
                    "kind": "phone",
                    "label": "work",
                    "value": "0661 22 33 44",
                    "is_main": True,
                },
                {"kind": "email", "value": "alex@example.com"},
            ]
        },
    )

    contacts = body["contacts"]
    assert [c["value"] for c in contacts] == [
        "0555 12 34 56",
        "0661 22 33 44",
        "alex@example.com",
    ]
    assert [c["is_main"] for c in contacts] == [False, True, True]
    assert contacts[1]["value_e164"] == "+213661223344"
    assert contacts[2]["value_e164"] is None  # emails have no E.164


def test_unparseable_phone_is_kept_as_entered(logged_in: TestClient, person):
    body = _put(
        logged_in,
        person,
        "contacts",
        {"contacts": [{"kind": "phone", "value": "ext 42"}]},
    )
    assert body["contacts"][0]["value"] == "ext 42"
    assert body["contacts"][0]["value_e164"] is None


def test_international_phone_is_normalized(logged_in: TestClient, person):
    body = _put(
        logged_in,
        person,
        "contacts",
        {"contacts": [{"kind": "phone", "value": "+33 6 12 34 56 78"}]},
    )
    assert body["contacts"][0]["value_e164"] == "+33612345678"


def test_replacing_with_an_empty_list_clears(logged_in: TestClient, person):
    _put(
        logged_in,
        person,
        "contacts",
        {"contacts": [{"kind": "email", "value": "a@example.com"}]},
    )
    assert _put(logged_in, person, "contacts", {"contacts": []})["contacts"] == []


# --- Family, tags, custom fields, spaces ------------------------------------------------


def test_replace_family(logged_in: TestClient, person):
    family = [
        {"name": "Sam Example", "relation": "father"},
        {"name": "Kim Example", "relation": "sister"},
    ]
    assert _put(logged_in, person, "family", {"family": family})["family"] == [
        {**f, "note": None, "person_id": None} for f in family
    ]


def test_replace_tags_deduplicates_ignoring_case(logged_in: TestClient, person):
    body = _put(
        logged_in,
        person,
        "tags",
        {
            "tags": [
                {"kind": "hobby", "value": "Chess"},
                {"kind": "hobby", "value": " chess "},
                {"kind": "like", "value": "Chess"},
            ]
        },
    )
    assert sorted((t["kind"], t["value"]) for t in body["tags"]) == [
        ("hobby", "Chess"),
        ("like", "Chess"),
    ]


def test_replace_custom_fields(logged_in: TestClient, person):
    fields = [{"label": "Instagram", "value": "@alex.example"}]
    assert (
        _put(logged_in, person, "custom-fields", {"custom_fields": fields})[
            "custom_fields"
        ]
        == fields
    )


def test_replace_spaces(logged_in: TestClient, db_session, person):
    a = make_space(db_session, "Horizon")
    b = make_space(db_session, "Yacine Academy")

    body = _put(logged_in, person, "spaces", {"space_ids": [str(a.id), str(b.id)]})
    assert sorted(body["space_ids"]) == sorted([str(a.id), str(b.id)])

    body = _put(logged_in, person, "spaces", {"space_ids": []})
    assert body["space_ids"] == []


def test_replace_spaces_with_unknown_space_is_422(logged_in: TestClient, person):
    response = logged_in.put(
        f"/api/people/{person['id']}/spaces", json={"space_ids": [str(uuid.uuid4())]}
    )
    assert response.status_code == 422


def test_collections_of_unknown_person_are_404(logged_in: TestClient):
    response = logged_in.put(f"/api/people/{uuid.uuid4()}/family", json={"family": []})
    assert response.status_code == 404


# --- Contact log -----------------------------------------------------------------------


def test_contact_log_and_last_contacted(logged_in: TestClient, person):
    url = f"/api/people/{person['id']}/logs"
    first = logged_in.post(
        url, json={"date": "2026-11-20", "text": "Talked about the partnership"}
    )
    assert first.status_code == 201
    assert first.json()["text"] == "Talked about the partnership"
    logged_in.post(url, json={"date": "2026-12-05", "text": "Coffee"})

    body = logged_in.get(f"/api/people/{person['id']}").json()
    assert [log["text"] for log in body["contact_logs"]] == [
        "Coffee",
        "Talked about the partnership",
    ]
    assert body["last_contacted"] == "2026-12-05"


def test_log_date_defaults_to_today(logged_in: TestClient, person):
    body = logged_in.post(
        f"/api/people/{person['id']}/logs", json={"text": "Quick call"}
    ).json()
    assert body["date"] == "2026-12-10"


def test_edit_and_delete_a_log(logged_in: TestClient, person):
    log = logged_in.post(
        f"/api/people/{person['id']}/logs", json={"date": "2026-12-01", "text": "Hi"}
    ).json()

    edited = logged_in.patch(
        f"/api/contact-logs/{log['id']}", json={"text": "Hello", "date": "2026-12-02"}
    ).json()
    assert edited["text"] == "Hello"
    assert edited["date"] == "2026-12-02"

    assert logged_in.delete(f"/api/contact-logs/{log['id']}").status_code == 204
    body = logged_in.get(f"/api/people/{person['id']}").json()
    assert body["contact_logs"] == []
    assert body["last_contacted"] is None
    assert logged_in.delete(f"/api/contact-logs/{log['id']}").status_code == 404


def test_empty_log_text_is_422(logged_in: TestClient, person):
    response = logged_in.post(f"/api/people/{person['id']}/logs", json={"text": " "})
    assert response.status_code == 422


# --- Tag autocomplete ------------------------------------------------------------------


def test_tag_autocomplete(logged_in: TestClient):
    for name, tags in [
        ("A Example", [("hobby", "Chess"), ("like", "Couscous")]),
        ("B Example", [("hobby", "chess"), ("hobby", "Cycling")]),
        ("C Example", [("hobby", "Reading")]),
    ]:
        logged_in.post(
            "/api/people",
            json={
                "full_name": name,
                "tags": [{"kind": k, "value": v} for k, v in tags],
            },
        )

    response = logged_in.get("/api/people/tags", params={"kind": "hobby", "q": "c"})

    assert response.status_code == 200
    # Most used first; "Chess"/"chess" count as one tag.
    assert response.json() == [
        {"kind": "hobby", "value": "Chess", "count": 2},
        {"kind": "hobby", "value": "Cycling", "count": 1},
    ]


# --- Task <-> people ----------------------------------------------------------------------


def test_link_people_to_a_task(logged_in: TestClient, db_session):
    space = make_space(db_session)
    task = make_task(db_session, space)
    a = make_person(db_session, "Alex Example")
    b = make_person(db_session, "Bea Example")

    response = logged_in.put(
        f"/api/tasks/{task.id}/people", json={"person_ids": [str(a.id), str(b.id)]}
    )
    assert response.status_code == 200
    assert sorted(response.json()["person_ids"]) == sorted([str(a.id), str(b.id)])

    by_person = logged_in.get("/api/tasks", params={"person_id": str(a.id)}).json()
    assert [t["id"] for t in by_person] == [str(task.id)]

    cleared = logged_in.put(f"/api/tasks/{task.id}/people", json={"person_ids": []})
    assert cleared.json()["person_ids"] == []


def test_link_unknown_person_to_a_task_is_422(logged_in: TestClient, db_session):
    task = make_task(db_session, make_space(db_session))
    response = logged_in.put(
        f"/api/tasks/{task.id}/people", json={"person_ids": [str(uuid.uuid4())]}
    )
    assert response.status_code == 422
