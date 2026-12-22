"""One JSON log line per request, with an id that is also in the answer."""

import json
import logging
import uuid

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import insert
from sqlalchemy.exc import IntegrityError

from app.core.request_log import JsonFormatter
from app.models import Person


@pytest.fixture
def lines(caplog: pytest.LogCaptureFixture):
    caplog.set_level(logging.INFO, logger="organizy.request")

    def _lines() -> list[dict]:
        records = [r for r in caplog.records if r.name == "organizy.request"]
        return [json.loads(JsonFormatter().format(r)) for r in records]

    return _lines


def test_a_request_is_one_json_line_with_its_id(client: TestClient, lines):
    response = client.get("/api/spaces")  # not logged in
    [line] = lines()
    assert line["request_id"] == response.headers["X-Request-ID"]
    assert (line["method"], line["path"], line["status"]) == ("GET", "/api/spaces", 401)
    assert line["ms"] >= 0
    assert line["level"] == "INFO"


def test_every_request_has_its_own_id(client: TestClient):
    ids = {client.get("/health").headers["X-Request-ID"] for _ in range(3)}
    assert len(ids) == 3


def test_what_was_searched_is_never_logged(logged_in: TestClient, lines):
    logged_in.get("/api/people", params={"q": "Rania Example"})
    assert "Rania" not in json.dumps(lines())


def test_health_checks_are_only_logged_when_they_fail(client: TestClient, lines):
    client.get("/health")
    assert lines() == []


def test_a_crash_is_logged_with_the_request_id(app, lines, caplog):
    @app.get("/boom")
    def boom():
        raise RuntimeError("broken")

    with TestClient(app, raise_server_exceptions=False) as client:
        response = client.get("/boom")
    assert response.status_code == 500
    assert response.json() == {"detail": "Internal Server Error"}
    [line] = lines()
    assert line["status"] == 500
    assert line["request_id"] == response.headers["X-Request-ID"]
    assert "RuntimeError: broken" in line["error"]


def test_database_errors_are_logged_without_the_row(db_session):
    person = insert(Person).values(id=uuid.uuid4(), full_name="Rania Example")
    db_session.execute(person)
    with pytest.raises(IntegrityError) as failed:
        db_session.execute(person)
    record = logging.LogRecord(
        "x", logging.ERROR, "x", 1, "failed: %s", (failed.value,), failed._excinfo
    )
    text = JsonFormatter().format(record)
    assert "duplicate key" in text
    assert "Rania" not in text
    assert "DETAIL: (hidden)" in text
