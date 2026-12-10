import pytest

from app import cli
from app.core.security import verify_password


def _feed_getpass(monkeypatch, *answers: str) -> None:
    replies = iter(answers)
    monkeypatch.setattr(cli.getpass, "getpass", lambda prompt="": next(replies))


def test_hash_password_prints_a_ready_to_paste_env_line(monkeypatch, capsys):
    _feed_getpass(monkeypatch, "my password", "my password")

    assert cli.main(["hash-password"]) == 0

    line = capsys.readouterr().out.strip().splitlines()[-1]
    assert line.startswith("ADMIN_PASSWORD_HASH='$argon2id$")
    assert line.endswith("'")
    hashed = line.removeprefix("ADMIN_PASSWORD_HASH='").removesuffix("'")
    assert verify_password("my password", hashed)


def test_hash_password_rejects_a_mismatched_confirmation(monkeypatch, capsys):
    _feed_getpass(monkeypatch, "one", "two")

    assert cli.main(["hash-password"]) == 1
    assert "ADMIN_PASSWORD_HASH" not in capsys.readouterr().out


def test_hash_password_rejects_an_empty_password(monkeypatch, capsys):
    _feed_getpass(monkeypatch, "", "")

    assert cli.main(["hash-password"]) == 1
    assert "ADMIN_PASSWORD_HASH" not in capsys.readouterr().out


def test_cli_requires_a_command():
    with pytest.raises(SystemExit):
        cli.main([])
