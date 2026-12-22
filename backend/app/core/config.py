"""Application settings, read from environment variables (and the repo-root .env)."""

from functools import lru_cache
from pathlib import Path
from typing import Annotated, Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

# backend/app/core/config.py -> parents[3] is the repo root.
# In Docker this file won't exist; real env vars are used instead.
_ROOT_ENV_FILE = Path(__file__).resolve().parents[3] / ".env"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=_ROOT_ENV_FILE,
        env_file_encoding="utf-8",
        extra="ignore",  # .env also holds POSTGRES_* vars used by docker compose
    )

    # Defaults match docker-compose.dev.yml so a fresh clone works out of the box.
    database_url: str = "postgresql+psycopg://organizy:organizy@127.0.0.1:5432/organizy"
    test_database_url: str = (
        "postgresql+psycopg://organizy:organizy@127.0.0.1:5432/organizy_test"
    )
    # Seconds to wait for a DB connection before failing (libpq minimum: 2).
    db_connect_timeout: int = 5

    # Env var TZ (case-insensitive match). Must be a valid IANA zone name.
    tz: str = "Africa/Algiers"
    # First day of the week for "This week" on Home (SPEC: Sunday by default).
    week_start: Literal[
        "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"
    ] = "sunday"

    # Where uploaded files (person photos) live. Docker mounts a volume here.
    uploads_dir: Path = _ROOT_ENV_FILE.parent / "uploads"

    # `seed demo` adds 3 fake people only when this is true (dev only, never prod).
    seed_demo: bool = False

    # /docs, /redoc and /openapi.json list every route: served only when this is
    # true (local development). gen:api reads the schema from the code instead.
    api_docs: bool = False

    # Log lines as JSON (the Docker images set it; plain text in development).
    json_logs: bool = False

    # --- Auth ---
    # argon2 hash of the single user's password (python -m app.cli hash-password).
    # None = nobody can log in (safe default for a fresh clone).
    admin_password_hash: str | None = None
    # Sliding lifetime: every authenticated request pushes the expiry this far ahead.
    session_ttl_days: int = 30
    session_cookie_name: str = "organizy_session"
    # Origins allowed to send state-changing requests (CSRF check). Env var is a
    # comma-separated list; NoDecode stops pydantic-settings expecting JSON.
    allowed_origins: Annotated[list[str], NoDecode] = ["http://localhost:3000"]

    @field_validator("tz")
    @classmethod
    def _valid_timezone(cls, value: str) -> str:
        try:
            ZoneInfo(value)
        except (ZoneInfoNotFoundError, ValueError) as exc:
            raise ValueError(f"Unknown time zone: {value!r}") from exc
        return value

    @field_validator("week_start", mode="before")
    @classmethod
    def _lower_week_start(cls, value: object) -> object:
        return value.strip().lower() if isinstance(value, str) else value

    @property
    def week_start_iso(self) -> int:
        """ISO weekday number of the first day of the week (1 = Monday)."""
        days = ("monday", "tuesday", "wednesday", "thursday", "friday", "saturday")
        return days.index(self.week_start) + 1 if self.week_start in days else 7

    @field_validator("allowed_origins", mode="before")
    @classmethod
    def _split_origins(cls, value: object) -> object:
        if isinstance(value, str):
            return [origin.strip() for origin in value.split(",") if origin.strip()]
        return value


@lru_cache
def get_settings() -> Settings:
    return Settings()
