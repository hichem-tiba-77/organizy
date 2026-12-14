"""The B10 CHECKs are added NOT VALID: a row that already breaks one (written
before the rule existed) must not make the upgrade fail on real data. New
writes are checked.

Runs in a transaction that is rolled back, so the test database stays at head.
"""

import pytest
from alembic import command
from sqlalchemy import Engine, text
from sqlalchemy.exc import IntegrityError

from tests.migrations import alembic_config

BEFORE = "8a2c4eb9fcec"  # people round 2


def test_old_rows_breaking_a_rule_survive_the_upgrade(engine: Engine) -> None:
    with engine.connect() as connection:
        transaction = connection.begin()
        try:
            config = alembic_config(connection)
            command.downgrade(config, BEFORE)
            connection.execute(
                text(
                    "INSERT INTO events (title, date, start_time, end_time)"
                    " VALUES ('Old event', DATE '2026-12-01', TIME '14:00',"
                    " TIME '13:00')"
                )
            )

            command.upgrade(config, "head")

            assert (
                connection.execute(
                    text("SELECT count(*) FROM events WHERE title = 'Old event'")
                ).scalar_one()
                == 1
            )
            with (
                pytest.raises(IntegrityError, match="end_not_before_start"),
                connection.begin_nested(),
            ):
                connection.execute(
                    text(
                        "INSERT INTO events (title, date, start_time, end_time)"
                        " VALUES ('New event', DATE '2026-12-02', TIME '14:00',"
                        " TIME '13:00')"
                    )
                )
        finally:
            transaction.rollback()
