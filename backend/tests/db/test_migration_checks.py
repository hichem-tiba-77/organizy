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
NOT_VALID = "2190823ea781"  # the checks, for new writes only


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

            command.upgrade(config, NOT_VALID)

            # All three are NOT VALID, so old rows of any table are never
            # scanned (only events gets a breaking row here).
            unvalidated = connection.execute(
                text(
                    "SELECT conname FROM pg_constraint WHERE NOT convalidated"
                    " AND conname IN ('ck_events_end_not_before_start',"
                    " 'ck_person_family_not_linked_to_self',"
                    " 'ck_ideas_task_link_means_converted') ORDER BY conname"
                )
            ).scalars()
            assert list(unvalidated) == [
                "ck_events_end_not_before_start",
                "ck_ideas_task_link_means_converted",
                "ck_person_family_not_linked_to_self",
            ]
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


def test_the_follow_up_validates_the_old_rows(engine: Engine) -> None:
    """With clean data every check ends up validated; a row that breaks one
    stops the upgrade instead of being changed or hidden."""
    with engine.connect() as connection:
        transaction = connection.begin()
        try:
            config = alembic_config(connection)
            command.downgrade(config, NOT_VALID)
            command.downgrade(config, BEFORE)
            command.upgrade(config, "head")
            unvalidated = connection.execute(
                text("SELECT count(*) FROM pg_constraint WHERE NOT convalidated")
            ).scalar_one()
            assert unvalidated == 0

            command.downgrade(config, BEFORE)
            connection.execute(
                text(
                    "INSERT INTO events (title, date, start_time, end_time)"
                    " VALUES ('Old event', DATE '2026-12-01', TIME '14:00',"
                    " TIME '13:00')"
                )
            )
            with pytest.raises(IntegrityError, match="end_not_before_start"):
                command.upgrade(config, "head")
        finally:
            transaction.rollback()
