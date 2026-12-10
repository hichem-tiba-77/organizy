from app.core.config import Settings

# A real-looking argon2 hash: full of "$", which shells and compose like to expand.
ARGON2_HASH = "$argon2id$v=19$m=65536,t=3,p=4$c2FsdHNhbHQ$aGFzaGhhc2hoYXNoaGFzaA"


def test_single_quoted_hash_in_env_file_is_read_literally(tmp_path, monkeypatch):
    monkeypatch.delenv("ADMIN_PASSWORD_HASH", raising=False)
    env_file = tmp_path / ".env"
    env_file.write_text(f"ADMIN_PASSWORD_HASH='{ARGON2_HASH}'\n", encoding="utf-8")

    assert Settings(_env_file=env_file).admin_password_hash == ARGON2_HASH


def test_allowed_origins_is_a_comma_separated_env_var(monkeypatch):
    monkeypatch.setenv(
        "ALLOWED_ORIGINS", "http://localhost:3000, https://organizy.example.com"
    )
    assert Settings(_env_file=None).allowed_origins == [
        "http://localhost:3000",
        "https://organizy.example.com",
    ]


def test_auth_defaults(monkeypatch):
    for name in ("ADMIN_PASSWORD_HASH", "ALLOWED_ORIGINS", "SESSION_TTL_DAYS"):
        monkeypatch.delenv(name, raising=False)
    settings = Settings(_env_file=None)
    assert settings.admin_password_hash is None
    assert settings.session_ttl_days == 30
    assert settings.allowed_origins == ["http://localhost:3000"]
