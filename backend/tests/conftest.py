"""Shared fixtures. API tests use the real organizy_test Postgres database."""

from collections.abc import Iterator
from datetime import UTC, datetime
from zoneinfo import ZoneInfo

import pytest
from alembic import command
from argon2 import PasswordHasher
from fastapi.testclient import TestClient
from sqlalchemy import Engine
from sqlalchemy.orm import Session

from app.api.deps import get_db
from app.core.clock import Clock, get_clock
from app.core.config import Settings, get_settings
from app.core.db import make_engine
from app.core.ratelimit import limiter
from app.main import create_app
from tests.db_guard import UnsafeTestDatabase, assert_test_database
from tests.migrations import alembic_config

TEST_PASSWORD = "correct horse battery staple"
ALLOWED_ORIGIN = "http://localhost:3000"
# Cheapest argon2 parameters: verify() reads them from the hash, so tests stay fast.
_FAST_HASHER = PasswordHasher(time_cost=1, memory_cost=8, parallelism=1)


class FakeClock(Clock):
    """A Clock whose instant tests can move: ``clock.now_instant += timedelta(...)``."""

    def __init__(self, instant: datetime) -> None:
        self.now_instant = instant
        super().__init__(ZoneInfo("Africa/Algiers"), utcnow=lambda: self.now_instant)


@pytest.fixture(scope="session")
def engine() -> Iterator[Engine]:
    """Test DB engine. The schema is built by the real Alembic migrations
    (not metadata.create_all), so every test run also tests the migrations.
    """
    url = get_settings().test_database_url
    try:
        assert_test_database(url)
    except UnsafeTestDatabase as exc:
        pytest.exit(str(exc), returncode=2)
    engine = make_engine(url)
    with engine.begin() as connection:
        command.upgrade(alembic_config(connection), "head")
    yield engine
    engine.dispose()


@pytest.fixture
def db_session(engine: Engine) -> Iterator[Session]:
    """A session inside an outer transaction that is rolled back after each test,
    so tests never leak data into each other (even if the code under test commits).
    """
    with engine.connect() as connection:
        transaction = connection.begin()
        session = Session(bind=connection, join_transaction_mode="create_savepoint")
        try:
            yield session
        finally:
            session.close()
            transaction.rollback()


@pytest.fixture(autouse=True)
def _reset_rate_limits() -> Iterator[None]:
    """The login limiter is process-wide (in-memory): start every test fresh."""
    limiter.reset()
    yield
    limiter.reset()


@pytest.fixture
def settings(tmp_path) -> Settings:
    """Settings independent of the developer's .env, with a known password and
    a throwaway uploads folder."""
    return Settings(
        _env_file=None,
        admin_password_hash=_FAST_HASHER.hash(TEST_PASSWORD),
        allowed_origins=[ALLOWED_ORIGIN],
        uploads_dir=tmp_path / "uploads",
    )


@pytest.fixture
def clock() -> FakeClock:
    return FakeClock(datetime(2026, 12, 10, 9, 0, tzinfo=UTC))


@pytest.fixture
def app(db_session: Session, settings: Settings, clock: FakeClock):
    app = create_app()
    app.dependency_overrides[get_db] = lambda: db_session
    app.dependency_overrides[get_settings] = lambda: settings
    app.dependency_overrides[get_clock] = lambda: clock
    return app


@pytest.fixture
def client(app) -> Iterator[TestClient]:
    # https: the session cookie is Secure, and httpx only sends it over https.
    with TestClient(app, base_url="https://testserver") as test_client:
        yield test_client


@pytest.fixture
def logged_in(client: TestClient) -> TestClient:
    response = client.post("/api/auth/login", json={"password": TEST_PASSWORD})
    assert response.status_code == 200, response.text
    return client
