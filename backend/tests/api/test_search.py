"""Global search (command palette): grouped results, typo-tolerant (pg_trgm),
archived items included with a flag (decision 16)."""

from datetime import date

from fastapi.testclient import TestClient

from tests.factories import (
    make_event,
    make_idea,
    make_person,
    make_space,
    make_step,
    make_task,
)


def _search(client: TestClient, q: str, **params) -> dict:
    response = client.get("/api/search", params={"q": q, **params})
    assert response.status_code == 200, response.text
    return response.json()


def _titles(hits: list[dict]) -> list[str]:
    return [hit["title"] for hit in hits]


def test_results_are_grouped_by_type(logged_in: TestClient, db_session):
    horizon = make_space(db_session, "Horizon")
    make_task(db_session, horizon, "LabLabee partnership")
    make_person(db_session, "Lab Example", nickname="Labby")
    make_idea(db_session, horizon, "Lab tour for members")
    make_event(db_session, horizon, "Lab visit", on=date(2026, 12, 14))
    make_space(db_session, "Lab space", position=1)
    make_task(db_session, horizon, "Unrelated")

    body = _search(logged_in, "lab")

    assert _titles(body["tasks"]) == ["LabLabee partnership"]
    assert _titles(body["people"]) == ["Lab Example"]
    assert _titles(body["ideas"]) == ["Lab tour for members"]
    assert _titles(body["events"]) == ["Lab visit"]
    assert _titles(body["spaces"]) == ["Lab space"]
    task = body["tasks"][0]
    assert task["space_id"] == str(horizon.id)
    assert task["subtitle"] == "Horizon"
    assert body["events"][0]["subtitle"] == "2026-12-14"
    assert body["people"][0]["subtitle"] == "Labby"


def test_typos_still_match(logged_in: TestClient, db_session):
    space = make_space(db_session)
    make_task(db_session, space, "Metwork partnership")
    make_person(db_session, "Samira Example")

    assert _titles(_search(logged_in, "partnrship")["tasks"]) == ["Metwork partnership"]
    assert _titles(_search(logged_in, "samra")["people"]) == ["Samira Example"]


def test_fuzzy_match_stays_within_one_word(logged_in: TestClient, db_session):
    """ "chassis" shares letters with "the thesis chapter" across words; that is
    noise, not a typo. One-word typos still match ("cofee", "englsh")."""
    space = make_space(db_session)
    make_task(db_session, space, "Write the thesis chapter")
    make_task(db_session, space, "English Coffee")

    assert _search(logged_in, "chassis")["tasks"] == []
    assert _titles(_search(logged_in, "cofee")["tasks"]) == ["English Coffee"]
    assert _titles(_search(logged_in, "englsh")["tasks"]) == ["English Coffee"]


def test_best_matches_first(logged_in: TestClient, db_session):
    space = make_space(db_session)
    make_task(db_session, space, "Write the poster text for the coffee")
    make_task(db_session, space, "Poster")

    assert _titles(_search(logged_in, "poster")["tasks"]) == [
        "Poster",
        "Write the poster text for the coffee",
    ]


def test_tasks_match_description_and_steps(logged_in: TestClient, db_session):
    space = make_space(db_session)
    make_task(db_session, space, "Coffee", description="Book the amphitheatre")
    with_step = make_task(db_session, space, "Partnership")
    make_step(db_session, with_step, "Send the proposal deck")

    assert _titles(_search(logged_in, "amphitheatre")["tasks"]) == ["Coffee"]
    assert _titles(_search(logged_in, "proposal deck")["tasks"]) == ["Partnership"]


def test_archived_items_are_included_and_flagged(logged_in: TestClient, db_session):
    old = make_space(db_session, "Old club", archived=True)
    make_task(db_session, old, "Old robotics task")

    body = _search(logged_in, "robotics")

    [hit] = body["tasks"]
    assert hit["archived"] is True
    assert _search(logged_in, "old club")["spaces"][0]["archived"] is True


def test_like_wildcards_are_literal(logged_in: TestClient, db_session):
    space = make_space(db_session)
    make_task(db_session, space, "100% done")
    make_task(db_session, space, "Something else")

    assert _titles(_search(logged_in, "%")["tasks"]) == ["100% done"]
    assert _titles(_search(logged_in, "_")["tasks"]) == []


def test_limit_per_group(logged_in: TestClient, db_session):
    space = make_space(db_session)
    for n in range(8):
        make_task(db_session, space, f"Poster {n}")

    assert len(_search(logged_in, "poster")["tasks"]) == 5
    assert len(_search(logged_in, "poster", limit=8)["tasks"]) == 8


def test_query_is_required(logged_in: TestClient):
    assert logged_in.get("/api/search").status_code == 422
    assert logged_in.get("/api/search", params={"q": "  "}).status_code == 422
