import anyio
import httpx
import pytest
from conftest import PASSWORD, FakeApi

from organizy_mcp.client import OrganizyClient, OrganizyError

pytestmark = pytest.mark.anyio


async def test_login_once_cookie_reused_over_http(client, api):
    await client.get_json("/api/spaces")
    await client.get_json("/api/spaces")
    assert api.logins == 1
    authed = [r for r in api.requests if r.url.path == "/api/spaces"]
    assert len(authed) == 2
    for r in authed:
        assert r.headers["cookie"] == "organizy_session=tok-abc1"


async def test_origin_sent_and_password_only_in_login_body(client, api):
    await client.get_json("/api/spaces")
    for r in api.requests:
        assert r.headers["origin"] == "http://localhost:3100"
        assert PASSWORD not in " ".join(r.headers.values())
        if r.url.path != "/api/auth/login":
            assert PASSWORD.encode() not in r.content
        else:
            assert PASSWORD.encode() in r.content


async def test_relogin_once_on_401_then_success(client, api):
    await client.get_json("/api/spaces")
    api.reject_next = 1
    assert await client.get_json("/api/spaces")
    assert api.logins == 2


async def test_second_401_is_an_error(client, api):
    await client.get_json("/api/spaces")
    api.always_401 = True
    with pytest.raises(OrganizyError, match="Not authenticated"):
        await client.get_json("/api/spaces")
    assert api.logins == 2


async def test_login_401_is_actionable(client, api):
    api.login_status = 401
    with pytest.raises(OrganizyError, match="ORGANIZY_PASSWORD_FILE") as e:
        await client.get_json("/api/spaces")
    assert PASSWORD not in str(e.value)


async def test_login_429(client, api):
    api.login_status = 429
    with pytest.raises(OrganizyError, match="wait a minute"):
        await client.get_json("/api/spaces")


async def test_connect_error_message(client, api):
    api.connect_error = True
    with pytest.raises(OrganizyError, match="Cannot reach Organizy at http://local"):
        await client.get_json("/api/spaces")


async def test_missing_cookie_in_login_reply(config):
    def handler(req):
        return httpx.Response(200, json={})

    c = OrganizyClient(config, transport=httpx.MockTransport(handler))
    with pytest.raises(OrganizyError, match="no session cookie"):
        await c.get_json("/api/spaces")


async def test_422_includes_detail(config):
    api = FakeApi()

    def handler(req):
        if req.url.path == "/api/auth/login":
            return api.handler(req)
        return httpx.Response(
            422, json={"detail": [{"loc": ["query", "q"], "msg": "too short"}]}
        )

    c = OrganizyClient(config, transport=httpx.MockTransport(handler))
    with pytest.raises(OrganizyError, match="query.q: too short"):
        await c.get_json("/api/search")


async def test_5xx_short_message(config):
    api = FakeApi()

    def handler(req):
        if req.url.path == "/api/auth/login":
            return api.handler(req)
        return httpx.Response(503, text="<html>secret internals</html>")

    c = OrganizyClient(config, transport=httpx.MockTransport(handler))
    with pytest.raises(OrganizyError, match="HTTP 503") as e:
        await c.get_json("/api/spaces")
    assert "internals" not in str(e.value)


async def test_parallel_first_calls_share_one_login(api, config):
    async def slow_handler(req: httpx.Request) -> httpx.Response:
        await anyio.sleep(0.01)  # let the other calls start meanwhile
        return api.handler(req)

    client = OrganizyClient(config, transport=httpx.MockTransport(slow_handler))
    async with anyio.create_task_group() as tg:
        for _ in range(3):
            tg.start_soon(client.get_json, "/api/spaces")
    assert api.logins == 1


async def test_login_403_names_origin(client, api):
    api.login_status = 403
    with pytest.raises(OrganizyError, match="ORGANIZY_ORIGIN"):
        await client.get_json("/api/spaces")


async def test_failed_login_not_retried_at_once(client, api):
    api.login_status = 401
    for _ in range(3):
        with pytest.raises(OrganizyError, match="Login refused"):
            await client.get_json("/api/spaces")
    assert api.logins == 1  # the rate limit (5/min) is not burned


async def test_login_retried_after_cooldown(client, api, monkeypatch):
    api.login_status = 401
    with pytest.raises(OrganizyError):
        await client.get_json("/api/spaces")
    api.login_status = 200
    monkeypatch.setattr("organizy_mcp.client.LOGIN_RETRY_AFTER", 0.0)
    assert await client.get_json("/api/spaces")
    assert api.logins == 2
