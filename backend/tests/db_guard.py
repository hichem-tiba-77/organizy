"""Safety net: pytest runs Alembic migrations and writes rows, so it must only
ever touch a throwaway database whose name ends in ``_test``.

A wrong TEST_DATABASE_URL (e.g. copied from DATABASE_URL) would otherwise
migrate the real Organizy database, which holds real people's data.
"""

from sqlalchemy.engine import make_url


class UnsafeTestDatabase(RuntimeError):
    """The configured test database is not a throwaway ``*_test`` database."""


def assert_test_database(url: str) -> None:
    name = make_url(url).database or ""
    if not name.endswith("_test"):
        # Only the database name: never echo the URL, it holds the password.
        raise UnsafeTestDatabase(
            f"Refusing to run tests on database {name!r}: its name must end in "
            "'_test'. Check TEST_DATABASE_URL."
        )
