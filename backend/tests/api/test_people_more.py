"""People, round 2 (decisions 32-36): family and friends, social profiles, work
history, several notes per person, and richer contact-log entries.

Fake people only (CLAUDE.md privacy rule): example.com, made-up names.
"""

import pytest
from fastapi.testclient import TestClient


def _create(client: TestClient, **fields) -> dict:
    response = client.post("/api/people", json={"full_name": "Alex Example", **fields})
    assert response.status_code == 201, response.text
    return response.json()


def _put(client: TestClient, person: dict, what: str, payload) -> dict:
    response = client.put(f"/api/people/{person['id']}/{what}", json=payload)
    assert response.status_code == 200, response.text
    return response.json()


@pytest.fixture
def person(logged_in: TestClient) -> dict:
    return _create(logged_in)


# --- Family and friends (decision 32) ---------------------------------------------


@pytest.mark.parametrize(
    "relation",
    [
        "grandfather",
        "grandmother",
        "uncle",
        "aunt",
        "cousin",
        "nephew",
        "niece",
        "in_law",
        "fiance",
        "friend",
        "best_friend",
    ],
)
def test_new_relations_are_accepted(logged_in: TestClient, person, relation):
    body = _put(
        logged_in,
        person,
        "family",
        {"family": [{"name": "Sam Example", "relation": relation}]},
    )
    assert body["family"][0]["relation"] == relation


def test_unknown_relation_is_422(logged_in: TestClient, person):
    response = logged_in.put(
        f"/api/people/{person['id']}/family",
        json={"family": [{"name": "Sam Example", "relation": "neighbour-ish"}]},
    )
    assert response.status_code == 422


def test_family_entry_has_a_note_and_an_optional_link(logged_in: TestClient, person):
    cousin = _create(logged_in, full_name="Robin Example")

    body = _put(
        logged_in,
        person,
        "family",
        {
            "family": [
                {
                    "name": "Robin Example",
                    "relation": "cousin",
                    "note": "  mother's side ",
                    "person_id": cousin["id"],
                },
                {"name": "Kim Example", "relation": "friend"},
            ]
        },
    )

    first, second = body["family"]
    assert first == {
        "name": "Robin Example",
        "relation": "cousin",
        "note": "mother's side",
        "person_id": cousin["id"],
    }
    assert second["note"] is None and second["person_id"] is None


def test_profile_shows_who_lists_them_as_family(logged_in: TestClient, person):
    """Rania lists Sam as her best friend: Sam's profile says "Best friend of
    Rania". Someone Sam already lists back is not repeated."""
    sam = _create(logged_in, full_name="Sam Example")
    rania = _create(logged_in, full_name="Rania Example")
    entry = {"name": "Sam Example", "relation": "best_friend", "person_id": sam["id"]}
    _put(logged_in, rania, "family", {"family": [entry]})
    _put(logged_in, person, "family", {"family": [{**entry, "relation": "cousin"}]})
    # Sam lists Alex back already: only Rania is a back-link.
    back = {"name": "Alex Example", "relation": "cousin", "person_id": person["id"]}
    _put(logged_in, sam, "family", {"family": [back]})

    profile = logged_in.get(f"/api/people/{sam['id']}").json()

    assert profile["linked_from"] == [
        {
            "person_id": rania["id"],
            "full_name": "Rania Example",
            "relation": "best_friend",
        }
    ]
    assert logged_in.get(f"/api/people/{rania['id']}").json()["linked_from"] == []


def test_family_link_to_self_or_unknown_person_is_422(logged_in: TestClient, person):
    url = f"/api/people/{person['id']}/family"
    for target in (person["id"], "00000000-0000-0000-0000-000000000000"):
        response = logged_in.put(
            url,
            json={"family": [{"name": "X", "relation": "friend", "person_id": target}]},
        )
        assert response.status_code == 422, target


def test_deleting_a_linked_person_keeps_the_entry_by_name(
    logged_in: TestClient, person
):
    friend = _create(logged_in, full_name="Kim Example")
    _put(
        logged_in,
        person,
        "family",
        {
            "family": [
                {"name": "Kim Example", "relation": "friend", "person_id": friend["id"]}
            ]
        },
    )

    assert logged_in.delete(f"/api/people/{friend['id']}").status_code == 204

    body = logged_in.get(f"/api/people/{person['id']}").json()
    assert body["family"] == [
        {"name": "Kim Example", "relation": "friend", "note": None, "person_id": None}
    ]


# --- Social profiles (decision 33) -------------------------------------------------


@pytest.mark.parametrize(
    ("kind", "entered", "stored"),
    [
        ("instagram", "@sam.example", "sam.example"),
        ("instagram", "https://www.instagram.com/sam.example/?hl=en", "sam.example"),
        ("instagram", "instagram.com/sam_example", "sam_example"),
        ("linkedin", "https://www.linkedin.com/in/sam-example-123/", "sam-example-123"),
        ("facebook", "https://facebook.com/sam.example", "sam.example"),
        ("tiktok", "https://www.tiktok.com/@sam.example", "sam.example"),
        ("telegram", "https://t.me/sam_example", "sam_example"),
        ("telegram", "@sam_example", "sam_example"),
        ("website", "example.com/portfolio", "https://example.com/portfolio"),
        ("website", "https://example.com", "https://example.com"),
        ("website", "HTTPS://Example.com/X", "HTTPS://Example.com/X"),
        ("instagram", "@sam.example/", "sam.example"),
        ("instagram", "HTTPS://WWW.INSTAGRAM.COM/sam.example", "sam.example"),
        ("facebook", "https://m.facebook.com/sam.example", "sam.example"),
        (
            "facebook",
            "https://www.facebook.com/profile.php?id=100012345&ref=x",
            "profile.php?id=100012345",
        ),
    ],
)
def test_social_profiles_are_normalized(
    logged_in: TestClient, person, kind, entered, stored
):
    body = _put(
        logged_in,
        person,
        "contacts",
        {"contacts": [{"kind": kind, "value": entered}]},
    )
    contact = body["contacts"][0]
    assert contact["kind"] == kind
    assert contact["value"] == stored
    assert contact["value_e164"] is None


@pytest.mark.parametrize(
    ("kind", "value"),
    [
        ("instagram", "sam example"),
        ("instagram", "@"),
        ("website", "not a site"),
        ("myspace", "sam"),
        ("instagram", "https://www.instagram.com/p/AbC123/"),
        ("instagram", "https://www.instagram.com/reel/AbC123/"),
        ("linkedin", "https://www.linkedin.com/company/example-labs/"),
        ("facebook", "https://facebook.com/profile.php"),
    ],
)
def test_bad_social_profiles_are_422(logged_in: TestClient, person, kind, value):
    response = logged_in.put(
        f"/api/people/{person['id']}/contacts",
        json={"contacts": [{"kind": kind, "value": value}]},
    )
    assert response.status_code == 422


def test_error_names_the_network_properly(logged_in: TestClient, person):
    response = logged_in.put(
        f"/api/people/{person['id']}/contacts",
        json={"contacts": [{"kind": "linkedin", "value": "two words"}]},
    )
    assert "LinkedIn" in response.text


def test_service_normalizes_handles_too(db_session, clock):
    # Not only the HTTP schema: any caller (e.g. the demo seed) gets clean handles.
    from app.services import people as service

    person = service.create_person(
        db_session,
        {
            "full_name": "Seed Example",
            "contacts": [{"kind": "instagram", "value": "@seed.example"}],
        },
        clock,
    )
    assert person.contacts[0].value == "seed.example"


def test_create_with_a_linked_family_entry(logged_in: TestClient):
    friend = _create(logged_in, full_name="Kim Example")
    body = _create(
        logged_in,
        full_name="Robin Example",
        family=[
            {"name": "Kim Example", "relation": "friend", "person_id": friend["id"]}
        ],
    )
    assert body["family"][0]["person_id"] == friend["id"]


def test_profile_has_work_and_main_instagram(logged_in: TestClient, person):
    _put(
        logged_in,
        person,
        "contacts",
        {"contacts": [{"kind": "instagram", "value": "@sam.example"}]},
    )
    body = _put(
        logged_in,
        person,
        "jobs",
        {"jobs": [{"company": "Example Labs", "role": "Engineer", "is_current": True}]},
    )
    assert body["main_instagram"] == "sam.example"
    assert body["work"] == {"company": "Example Labs", "role": "Engineer"}


def test_card_shows_the_main_instagram(logged_in: TestClient, person):
    _put(
        logged_in,
        person,
        "contacts",
        {"contacts": [{"kind": "instagram", "value": "@sam.example"}]},
    )
    card = logged_in.get("/api/people").json()[0]
    assert card["main_instagram"] == "sam.example"


# --- Work history (decision 34) ----------------------------------------------------


def test_jobs_are_sorted_current_first_then_most_recent(logged_in: TestClient, person):
    body = _put(
        logged_in,
        person,
        "jobs",
        {
            "jobs": [
                {
                    "company": "Old Co",
                    "role": "Intern",
                    "start_year": 2019,
                    "end_year": 2020,
                },
                {
                    "company": " Example Labs ",
                    "role": " Engineer ",
                    "start_year": 2023,
                    "is_current": True,
                },
                {"company": "Middle Co", "start_year": 2020, "end_year": 2023},
            ]
        },
    )
    assert [j["company"] for j in body["jobs"]] == [
        "Example Labs",
        "Middle Co",
        "Old Co",
    ]
    assert body["jobs"][0] == {
        "company": "Example Labs",
        "role": "Engineer",
        "start_year": 2023,
        "end_year": None,
        "is_current": True,
    }
    assert body["jobs"][1]["role"] is None


@pytest.mark.parametrize(
    "job",
    [
        {"company": "X", "start_year": 2022, "end_year": 2020},
        {"company": "X", "end_year": 2021, "is_current": True},
        {"company": "   "},
        {"company": "X", "start_year": 1800},
    ],
)
def test_invalid_jobs_are_422(logged_in: TestClient, person, job):
    response = logged_in.put(f"/api/people/{person['id']}/jobs", json={"jobs": [job]})
    assert response.status_code == 422


def test_card_shows_the_current_job_and_search_finds_the_company(
    logged_in: TestClient, person
):
    _create(logged_in, full_name="Kim Example")
    _put(
        logged_in,
        person,
        "jobs",
        {
            "jobs": [
                {"company": "Old Co", "end_year": 2020},
                {"company": "Example Labs", "role": "Engineer", "is_current": True},
            ]
        },
    )

    found = logged_in.get("/api/people", params={"q": "example labs"}).json()
    assert [p["full_name"] for p in found] == ["Alex Example"]
    assert found[0]["work"] == {"company": "Example Labs", "role": "Engineer"}
    by_role = logged_in.get("/api/people", params={"q": "engineer"}).json()
    assert [p["full_name"] for p in by_role] == ["Alex Example"]

    kim = next(
        p
        for p in logged_in.get("/api/people").json()
        if p["full_name"] == "Kim Example"
    )
    assert kim["work"] is None


def test_past_jobs_only_show_no_current_work(logged_in: TestClient, person):
    _put(logged_in, person, "jobs", {"jobs": [{"company": "Old Co", "end_year": 2020}]})
    assert logged_in.get("/api/people").json()[0]["work"] is None


# --- Notes (decision 35) -----------------------------------------------------------


def test_several_notes_pinned_first_then_newest(logged_in: TestClient, person, clock):
    from datetime import timedelta

    url = f"/api/people/{person['id']}/notes"
    first = logged_in.post(url, json={"text": "Likes long walks"})
    assert first.status_code == 201, first.text
    clock.now_instant += timedelta(minutes=1)
    logged_in.post(url, json={"text": "  Prefers calls to texts  "})
    clock.now_instant += timedelta(minutes=1)
    logged_in.post(url, json={"text": "Allergic to peanuts", "pinned": True})

    notes = logged_in.get(f"/api/people/{person['id']}").json()["notes"]
    assert [n["text"] for n in notes] == [
        "Allergic to peanuts",
        "Prefers calls to texts",
        "Likes long walks",
    ]
    assert [n["pinned"] for n in notes] == [True, False, False]
    assert set(notes[0]) == {
        "id",
        "person_id",
        "text",
        "pinned",
        "created_at",
        "updated_at",
    }


def test_edit_pin_and_delete_a_note(logged_in: TestClient, person):
    note = logged_in.post(
        f"/api/people/{person['id']}/notes", json={"text": "Old"}
    ).json()

    body = logged_in.patch(
        f"/api/person-notes/{note['id']}", json={"text": "New", "pinned": True}
    ).json()
    assert (body["text"], body["pinned"]) == ("New", True)

    assert logged_in.delete(f"/api/person-notes/{note['id']}").status_code == 204
    assert logged_in.get(f"/api/people/{person['id']}").json()["notes"] == []
    assert logged_in.delete(f"/api/person-notes/{note['id']}").status_code == 404
    assert (
        logged_in.patch(
            f"/api/person-notes/{note['id']}", json={"text": "x"}
        ).status_code
        == 404
    )


def test_empty_note_is_422(logged_in: TestClient, person):
    response = logged_in.post(f"/api/people/{person['id']}/notes", json={"text": "  "})
    assert response.status_code == 422


def test_note_for_unknown_person_is_404(logged_in: TestClient):
    response = logged_in.post(
        "/api/people/00000000-0000-0000-0000-000000000000/notes", json={"text": "x"}
    )
    assert response.status_code == 404


def test_quick_add_notes_become_the_first_note(logged_in: TestClient):
    body = _create(logged_in, notes="Met at the robotics workshop")
    assert [n["text"] for n in body["notes"]] == ["Met at the robotics workshop"]


def test_notes_can_no_longer_be_patched_as_one_field(logged_in: TestClient, person):
    response = logged_in.patch(f"/api/people/{person['id']}", json={"notes": "Hi"})
    assert response.status_code == 422


# --- Contact log details (decision 36) --------------------------------------------


def test_log_entry_has_a_kind_and_details(logged_in: TestClient, person):
    response = logged_in.post(
        f"/api/people/{person['id']}/logs",
        json={
            "date": "2026-12-08",
            "kind": "meeting",
            "text": "Coffee about the partnership",
            "details": "  Talked budget, dates and the poster.\nFollow up Monday. ",
        },
    )
    assert response.status_code == 201, response.text
    log = response.json()
    assert log["kind"] == "meeting"
    assert log["details"] == "Talked budget, dates and the poster.\nFollow up Monday."
    assert log["date"] == "2026-12-08"


def test_log_defaults_to_other_with_no_details(logged_in: TestClient, person):
    log = logged_in.post(
        f"/api/people/{person['id']}/logs", json={"text": "Quick hello"}
    ).json()
    assert (log["kind"], log["details"]) == ("other", None)
    assert log["date"] == "2026-12-10"  # the server's today


def test_patch_log_details_and_kind(logged_in: TestClient, person):
    log = logged_in.post(
        f"/api/people/{person['id']}/logs", json={"text": "Call"}
    ).json()

    body = logged_in.patch(
        f"/api/contact-logs/{log['id']}", json={"kind": "call", "details": "Long call"}
    ).json()
    assert (body["kind"], body["details"]) == ("call", "Long call")

    cleared = logged_in.patch(
        f"/api/contact-logs/{log['id']}", json={"details": None}
    ).json()
    assert cleared["details"] is None


def test_unknown_log_kind_is_422(logged_in: TestClient, person):
    response = logged_in.post(
        f"/api/people/{person['id']}/logs", json={"text": "x", "kind": "carrier pigeon"}
    )
    assert response.status_code == 422


def test_a_contact_log_cannot_be_dated_in_the_future(logged_in: TestClient, person):
    """It records a conversation that happened (the FakeClock's today is
    2026-12-10): today and earlier are fine, tomorrow is 422."""
    url = f"/api/people/{person['id']}/logs"
    future = logged_in.post(url, json={"date": "2026-12-11", "text": "Not yet"})
    assert future.status_code == 422

    ok = logged_in.post(url, json={"date": "2026-12-10", "text": "Today"})
    assert ok.status_code == 201, ok.text
    log = ok.json()

    moved = logged_in.patch(
        f"/api/contact-logs/{log['id']}", json={"date": "2026-12-12"}
    )
    assert moved.status_code == 422
    past = logged_in.patch(
        f"/api/contact-logs/{log['id']}", json={"date": "2026-12-03"}
    )
    assert past.status_code == 200


def test_an_old_future_dated_log_can_still_be_edited(
    logged_in: TestClient, person, db_session
):
    """Logs saved before the rule may carry a future date: editing their text
    (the sheet sends the same date back) must still work."""
    import uuid
    from datetime import date

    from app.models import ContactLog

    log = ContactLog(
        person_id=uuid.UUID(person["id"]),
        date=date(2026, 12, 20),
        kind="other",
        text="Planned call",
    )
    db_session.add(log)
    db_session.flush()

    response = logged_in.patch(
        f"/api/contact-logs/{log.id}",
        json={"text": "Planned call, fixed", "date": "2026-12-20"},
    )
    assert response.status_code == 200, response.text
    moved = logged_in.patch(f"/api/contact-logs/{log.id}", json={"date": "2026-12-21"})
    assert moved.status_code == 422
