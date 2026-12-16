import json
from collections.abc import Callable

import httpx
import pytest
from mcp import Client

from organizy_mcp.client import OrganizyClient
from organizy_mcp.config import Config
from organizy_mcp.server import create_server

PASSWORD = "pw-test-123"
TOKEN = "tok-abc"
SPACE_ID = "11111111-1111-4111-8111-111111111111"
DEPT_ID = "22222222-2222-4222-8222-222222222222"
TASK_ID = "33333333-3333-4333-8333-333333333333"
MISSING_ID = "99999999-9999-4999-8999-999999999999"
PERSON_ID = "44444444-4444-4444-8444-444444444444"

SPACE = {
    "id": SPACE_ID,
    "name": "Demo Space",
    "color": "#123456",
    "icon": "D",
    "position": 0,
    "archived_at": None,
    "departments": [{"id": DEPT_ID, "name": "Demo Dept"}],
}


def make_task(i: int = 0, **kw):
    t = {
        "id": f"33333333-3333-4333-8333-{i:012d}",
        "space_id": SPACE_ID,
        "department_id": None,
        "title": f"Demo task {i}",
        "description": None,
        "due_date": "2026-12-20",
        "priority": "medium",
        "status": "todo",
        "progress": 0,
        "steps_total": 0,
        "steps_done": 0,
        "is_recurring": False,
        "waiting_on_person_id": None,
        "waiting_on_text": None,
        "nudge_on": None,
    }
    t.update(kw)
    return t


class FakeApi:
    """A tiny fake Organizy. Records every request."""

    def __init__(self) -> None:
        self.requests: list[httpx.Request] = []
        self.logins = 0
        self.login_status = 200
        self.reject_next = 0  # number of authed requests to answer 401
        self.always_401 = False
        self.tasks = [make_task(i) for i in range(1, 4)]
        self.connect_error = False
        self.detail_description: str | None = None

    def handler(self, req: httpx.Request) -> httpx.Response:
        self.requests.append(req)
        if self.connect_error:
            raise httpx.ConnectError("boom", request=req)
        path = req.url.path
        if path == "/api/auth/login":
            self.logins += 1
            if self.login_status != 200:
                return httpx.Response(self.login_status, json={"detail": "no"})
            return httpx.Response(
                200,
                json={"expires_at": "2027-01-01T00:00:00Z"},
                headers={
                    "set-cookie": f"organizy_session={TOKEN}{self.logins}; "
                    "Path=/; HttpOnly; Secure; SameSite=Lax"
                },
            )
        cookie = req.headers.get("cookie", "")
        if self.always_401 or self.reject_next or TOKEN not in cookie:
            if self.reject_next:
                self.reject_next -= 1
            return httpx.Response(401, json={"detail": "Not authenticated"})
        q = req.url.params
        if path == "/api/spaces":
            return httpx.Response(200, json=[SPACE])
        if path == "/api/tasks":
            return httpx.Response(200, json=self.tasks)
        if path == f"/api/tasks/{TASK_ID}":
            t = make_task(
                9,
                id=TASK_ID,
                title="Demo detail",
                status="waiting",
                waiting_on_text="Example Org",
                nudge_on="2026-12-18",
                progress=33,
                steps_total=2,
                steps_done=1,
                description=self.detail_description,
            )
            t["steps"] = [
                {"id": "s1", "title": "First", "weight": 1, "done": True},
                {"id": "s2", "title": "Second", "weight": 3, "done": False},
            ]
            return httpx.Response(200, json=t)
        if path.startswith("/api/tasks/"):
            return httpx.Response(404, json={"detail": "Task not found"})
        if path == "/api/search":
            hit = {
                "id": PERSON_ID,
                "title": "Sam Example",
                "subtitle": "sam@example.com",
                "space_id": None,
                "archived": False,
            }
            return httpx.Response(
                200,
                json={
                    "tasks": [],
                    "spaces": [],
                    "people": [hit],
                    "ideas": [],
                    "events": [],
                },
            )
        if path == "/api/agenda":
            day = q.get("date", "2026-12-16")
            return httpx.Response(
                200,
                json={
                    "date": day,
                    "is_today": "date" not in q,
                    "events": [
                        {
                            "id": "e1",
                            "title": "Demo meeting",
                            "start_time": "14:00:00",
                            "end_time": None,
                            "location": "Room 1",
                        }
                    ],
                    "birthdays": [
                        {
                            "person_id": PERSON_ID,
                            "full_name": "Sam Example",
                            "nickname": None,
                            "date": day,
                            "age": 30,
                        }
                    ],
                    "routine": [{"task_id": TASK_ID, "title": "Study", "done": False}],
                    "pins": [
                        {
                            "id": "p1",
                            "kind": "task",
                            "task_id": TASK_ID,
                            "step_id": None,
                            "title": "Pinned thing",
                            "task_title": None,
                            "done": True,
                            "priority": "high",
                        }
                    ],
                    "suggestions": [make_task(5)],
                    "previous_day_unfinished": 2,
                },
            )
        return httpx.Response(404, json={"detail": "nope"})


@pytest.fixture
def anyio_backend():
    return "asyncio"


@pytest.fixture
def api() -> FakeApi:
    return FakeApi()


@pytest.fixture
def config() -> Config:
    return Config(
        url="http://localhost:3100",
        origin="http://localhost:3100",
        password=PASSWORD,
    )


@pytest.fixture
def client(api: FakeApi, config: Config) -> OrganizyClient:
    return OrganizyClient(config, transport=httpx.MockTransport(api.handler))


@pytest.fixture
def call(client: OrganizyClient) -> Callable:
    """call(name, args) -> CallToolResult through an in-process MCP client."""

    async def _call(name: str, args: dict | None = None):
        async with Client(create_server(client)) as c:
            return await c.call_tool(name, args or {})

    return _call


def text(result) -> str:
    return result.content[0].text


def as_json(result):
    return json.loads(text(result))
