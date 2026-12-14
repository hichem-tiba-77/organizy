"""B1 (review 2026-12-14): the API docs are not public.

/docs, /redoc and /openapi.json describe every route. They are served only when
API_DOCS=true (local development). gen:api reads app.openapi() from the code,
so it keeps working with the routes off.
"""

import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app

DOC_PATHS = ["/docs", "/redoc", "/openapi.json", "/docs/oauth2-redirect"]


@pytest.mark.parametrize("path", DOC_PATHS)
def test_docs_are_off_by_default(path: str):
    client = TestClient(create_app(Settings(_env_file=None)))
    assert client.get(path).status_code == 404


@pytest.mark.parametrize("path", ["/docs", "/redoc", "/openapi.json"])
def test_docs_are_served_when_enabled(path: str):
    client = TestClient(create_app(Settings(_env_file=None, api_docs=True)))
    assert client.get(path).status_code == 200


def test_the_schema_is_still_available_in_code_for_gen_api():
    schema = create_app(Settings(_env_file=None)).openapi()
    assert "/api/tasks" in schema["paths"]
