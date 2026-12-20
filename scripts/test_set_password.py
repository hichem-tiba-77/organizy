"""Tests for scripts/set_password.py. Run: uv run --project backend pytest scripts -q

They only use fake text and a temporary .env, never the real one.
"""

import importlib.util
import io
import sys
from pathlib import Path

import pytest

_spec = importlib.util.spec_from_file_location(
    "set_password", Path(__file__).with_name("set_password.py")
)
sp = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(sp)

HASH = "$argon2id$v=19$m=65536,t=3,p=4$abc$def"


def test_replaces_the_key_and_keeps_other_lines():
    text, found = sp.update_env("A=1\nADMIN_PASSWORD_HASH=old\nB=2\n", HASH)
    assert found
    assert text == f"A=1\nADMIN_PASSWORD_HASH='{HASH}'\nB=2\n"


def test_adds_the_key_when_missing():
    text, found = sp.update_env("A=1\n", HASH)
    assert not found
    assert text == f"A=1\nADMIN_PASSWORD_HASH='{HASH}'\n"


def test_leaves_a_commented_key_alone():
    text, found = sp.update_env("# ADMIN_PASSWORD_HASH=example\n", HASH)
    assert not found
    assert text.splitlines() == [
        "# ADMIN_PASSWORD_HASH=example",
        f"ADMIN_PASSWORD_HASH='{HASH}'",
    ]


def test_matches_an_export_line():
    text, found = sp.update_env("export ADMIN_PASSWORD_HASH=old\n", HASH)
    assert found
    assert text == f"ADMIN_PASSWORD_HASH='{HASH}'\n"


def test_keeps_crlf_line_endings():
    text, _ = sp.update_env("A=1\r\nADMIN_PASSWORD_HASH=old\r\n", HASH)
    assert text == f"A=1\r\nADMIN_PASSWORD_HASH='{HASH}'\r\n"


def test_dollar_signs_are_kept_inside_single_quotes():
    text, _ = sp.update_env("", HASH)
    assert f"'{HASH}'" in text


def test_refuses_a_password_on_the_command_line(monkeypatch, capsys):
    monkeypatch.setattr(sys, "argv", ["set_password.py", "secret"])
    assert sp.main() == 1
    assert "argument" in capsys.readouterr().out


def test_main_updates_a_temp_env_atomically_with_a_backup(
    monkeypatch, tmp_path, capsys
):
    env = tmp_path / ".env"
    env.write_bytes(b"\xef\xbb\xbfADMIN_PASSWORD_HASH=old\nPOSTGRES_PASSWORD=fake\n")
    monkeypatch.setattr(sp, "ENV", env)
    monkeypatch.setattr(sys, "argv", ["set_password.py"])
    monkeypatch.setattr(sys, "stdin", io.StringIO("fake-test-pw\n"))

    assert sp.main() == 0

    lines = env.read_text(encoding="utf-8").splitlines()
    assert lines[0].startswith("ADMIN_PASSWORD_HASH='$argon2id$")
    assert lines[1] == "POSTGRES_PASSWORD=fake"
    backups = list(tmp_path.glob(".env.bak-*"))
    assert len(backups) == 1 and b"ADMIN_PASSWORD_HASH=old" in backups[0].read_bytes()
    assert not (tmp_path / ".env.tmp").exists()

    from app.core.security import verify_password

    assert verify_password("fake-test-pw", lines[0].split("=", 1)[1].strip("'"))
    out = capsys.readouterr().out
    assert "fake-test-pw" not in out and "$argon2id$" not in out


@pytest.mark.parametrize("piped", ["\n", ""])
def test_empty_password_is_refused(monkeypatch, tmp_path, piped):
    env = tmp_path / ".env"
    env.write_text("A=1\n", encoding="utf-8")
    monkeypatch.setattr(sp, "ENV", env)
    monkeypatch.setattr(sys, "argv", ["set_password.py"])
    monkeypatch.setattr(sys, "stdin", io.StringIO(piped))
    assert sp.main() == 1
    assert env.read_text(encoding="utf-8") == "A=1\n"
