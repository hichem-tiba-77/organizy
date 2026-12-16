import pytest

from organizy_mcp import server
from organizy_mcp.config import ConfigError, load_config

ENV = {"ORGANIZY_PASSWORD": "pw-secret-xyz"}


def test_default_is_sandbox():
    cfg = load_config(ENV)
    assert cfg.url == "http://localhost:3100"
    assert cfg.origin == "http://localhost:3100"


def test_trailing_slash_and_origin_override():
    env = {
        **ENV,
        "ORGANIZY_URL": "http://example.com:3100/",
        "ORGANIZY_ORIGIN": "http://o",
    }
    cfg = load_config(env)
    assert cfg.url == "http://example.com:3100"
    assert cfg.origin == "http://o"


@pytest.mark.parametrize(
    "url",
    [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://LOCALHOST:3000/",
        "http://[::1]:3000",
        "http://0.0.0.0:3000",
        "http://localhost.:3000",
        "http://app.localhost:3000",
        "http://127.0.0.2:3000",
        "http://[::ffff:127.0.0.1]:3000",
        "http://[0:0:0:0:0:0:0:1]:3000",
        "http://[::]:3000",
    ],
)
def test_guard_refuses_real_app(url):
    with pytest.raises(ConfigError, match="REAL"):
        load_config({**ENV, "ORGANIZY_URL": url})


def test_guard_refuses_name_that_resolves_here(monkeypatch):
    def fake_getaddrinfo(host, port, **kw):
        assert host == "myapp.example"
        return [(2, 1, 6, "", ("127.0.0.1", port))]

    monkeypatch.setattr("socket.getaddrinfo", fake_getaddrinfo)
    with pytest.raises(ConfigError, match="REAL"):
        load_config({**ENV, "ORGANIZY_URL": "http://myapp.example:3000"})


def test_no_dns_lookup_off_port_3000(monkeypatch):
    def boom(*a, **kw):
        raise AssertionError("DNS lookup not expected")

    monkeypatch.setattr("socket.getaddrinfo", boom)
    assert load_config({**ENV, "ORGANIZY_URL": "http://example.com:3100"})


def test_loopback_ip_gets_localhost_origin():
    cfg = load_config({**ENV, "ORGANIZY_URL": "http://127.0.0.1:3100"})
    assert cfg.url == "http://127.0.0.1:3100"
    assert cfg.origin == "http://localhost:3100"


@pytest.mark.parametrize("url", ["http://localhost:3000", "http://127.0.0.1:3000"])
def test_guard_allowed_on_purpose(url):
    cfg = load_config({**ENV, "ORGANIZY_URL": url, "ORGANIZY_ALLOW_REAL": "1"})
    assert cfg.allow_real


def test_rejects_non_http_url():
    with pytest.raises(ConfigError, match="http"):
        load_config({**ENV, "ORGANIZY_URL": "ftp://localhost:3100"})


def test_password_file_read_and_stripped(tmp_path):
    f = tmp_path / "password"
    f.write_text("  from-file \n")
    assert load_config({"ORGANIZY_PASSWORD_FILE": str(f)}).password == "from-file"


def test_password_env_wins(tmp_path):
    f = tmp_path / "password"
    f.write_text("from-file")
    cfg = load_config({**ENV, "ORGANIZY_PASSWORD_FILE": str(f)})
    assert cfg.password == "pw-secret-xyz"


def test_missing_password_names_both_vars():
    with pytest.raises(ConfigError) as e:
        load_config({})
    msg = str(e.value)
    assert "ORGANIZY_PASSWORD" in msg and "ORGANIZY_PASSWORD_FILE" in msg
    assert ".sandbox/password" in msg


def test_unreadable_and_empty_file(tmp_path):
    with pytest.raises(ConfigError, match="Cannot read"):
        load_config({"ORGANIZY_PASSWORD_FILE": str(tmp_path / "nope")})
    f = tmp_path / "empty"
    f.write_text("\n")
    with pytest.raises(ConfigError, match="empty"):
        load_config({"ORGANIZY_PASSWORD_FILE": str(f)})


def test_password_not_in_repr():
    cfg = load_config(ENV)
    assert "pw-secret-xyz" not in repr(cfg)
    assert "pw-secret-xyz" not in str(cfg)


def test_main_refuses_real_app(monkeypatch, capsys):
    monkeypatch.setenv("ORGANIZY_URL", "http://localhost:3000")
    monkeypatch.setenv("ORGANIZY_PASSWORD", "pw-secret-xyz")
    monkeypatch.delenv("ORGANIZY_ALLOW_REAL", raising=False)
    with pytest.raises(SystemExit) as e:
        server.main()
    assert e.value.code == 1
    captured = capsys.readouterr()
    assert captured.out == ""
    assert captured.err.startswith("organizy-mcp: ")
    assert "REAL" in captured.err
    assert "pw-secret-xyz" not in captured.err
