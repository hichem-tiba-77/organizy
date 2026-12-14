"""The test suite must never run migrations or tests against a real database."""

import pytest

from tests.db_guard import UnsafeTestDatabase, assert_test_database


@pytest.mark.parametrize(
    "url",
    [
        "postgresql+psycopg://organizy:organizy@127.0.0.1:5432/organizy_test",
        "postgresql+psycopg://u:p@db:5432/anything_test",
    ],
)
def test_accepts_databases_named_test(url: str) -> None:
    assert_test_database(url)


@pytest.mark.parametrize(
    "url",
    [
        "postgresql+psycopg://organizy:organizy@127.0.0.1:5432/organizy",
        "postgresql+psycopg://organizy:organizy@127.0.0.1:5432/organizy_e2e",
        "postgresql+psycopg://organizy:organizy@127.0.0.1:5432/test_organizy",
        "postgresql+psycopg://organizy:organizy@127.0.0.1:5432/",
    ],
)
def test_refuses_any_other_database(url: str) -> None:
    with pytest.raises(UnsafeTestDatabase, match="_test"):
        assert_test_database(url)


def test_error_does_not_leak_the_password() -> None:
    url = "postgresql+psycopg://organizy:s3cret@127.0.0.1:5432/organizy"
    with pytest.raises(UnsafeTestDatabase) as info:
        assert_test_database(url)
    assert "s3cret" not in str(info.value)
