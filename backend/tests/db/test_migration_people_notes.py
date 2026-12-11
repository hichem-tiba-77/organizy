"""The person notes migration (decision 35) must keep every existing note.

Runs in a transaction that is rolled back (Postgres DDL is transactional), so
the shared test database is left at head.
"""

from alembic import command
from sqlalchemy import Engine, text

from tests.migrations import alembic_config

BEFORE = "227e90199846"  # initial schema: notes was one column on people


def test_single_notes_move_to_the_notes_list_and_back(engine: Engine) -> None:
    with engine.connect() as connection:
        transaction = connection.begin()
        try:
            config = alembic_config(connection)
            command.downgrade(config, BEFORE)
            connection.execute(
                text(
                    "INSERT INTO people (full_name, notes) VALUES"
                    " ('Note Example', 'Met at the workshop'),"
                    " ('Blank Example', '   '),"
                    " ('None Example', NULL)"
                )
            )
            connection.execute(
                text(
                    "INSERT INTO person_custom_fields (person_id, label, value)"
                    " SELECT id, 'Instagram', 'https://instagram.com/blank.example/'"
                    " FROM people WHERE full_name = 'Blank Example'"
                    " UNION ALL SELECT id, 'Instagram', 'not a handle'"
                    " FROM people WHERE full_name = 'None Example'"
                )
            )

            command.upgrade(config, "head")

            rows = connection.execute(
                text(
                    "SELECT p.full_name, n.text, n.pinned FROM person_notes n"
                    " JOIN people p ON p.id = n.person_id ORDER BY p.full_name"
                )
            ).all()
            assert [tuple(r) for r in rows] == [
                ("Note Example", "Met at the workshop", False)
            ]
            moved = connection.execute(
                text(
                    "SELECT p.full_name, c.kind, c.value, c.is_main"
                    " FROM person_contacts c JOIN people p ON p.id = c.person_id"
                )
            ).all()
            assert [tuple(m) for m in moved] == [
                ("Blank Example", "instagram", "blank.example", True)
            ]
            left = connection.execute(
                text("SELECT value FROM person_custom_fields")
            ).all()
            assert [tuple(r) for r in left] == [("not a handle",)]
            kinds = connection.execute(
                text("SELECT DISTINCT kind FROM contact_logs")
            ).all()
            assert all(k == ("other",) for k in kinds)

            # What only the new schema can hold must survive a downgrade too.
            who = "(SELECT id FROM people WHERE full_name = 'Note Example')"
            for sql in (
                f"INSERT INTO person_notes (person_id, text) SELECT {who}, 'Second note'",
                "INSERT INTO person_contacts (person_id, kind, value, is_main)"
                f" SELECT {who}, 'instagram', 'note.example', true",
                "INSERT INTO person_jobs (person_id, company, role, is_current)"
                f" SELECT {who}, 'Example Labs', 'Designer', true",
                "INSERT INTO person_family (person_id, name, relation, note)"
                f" SELECT {who}, 'Kim Example', 'cousin', 'mother''s side'",
                "INSERT INTO contact_logs (person_id, date, kind, text, details)"
                f" SELECT {who}, DATE '2026-12-01', 'meeting', 'Coffee', 'Talked dates'",
            ):
                connection.execute(text(sql))

            command.downgrade(config, BEFORE)

            def one(sql: str):
                return connection.execute(text(sql)).scalar_one()

            notes = one("SELECT notes FROM people WHERE full_name = 'Note Example'")
            assert "Met at the workshop" in notes and "Second note" in notes
            fields = connection.execute(
                text(
                    "SELECT label, value FROM person_custom_fields f"
                    f" WHERE f.person_id = {who} ORDER BY position"
                )
            ).all()
            assert [tuple(f) for f in fields] == [
                ("Instagram", "note.example"),
                ("Work", "Example Labs (Designer)"),
            ]
            assert one("SELECT relation FROM person_family") == "other"
            assert one("SELECT name FROM person_family") == (
                "Kim Example (cousin, mother's side)"
            )
            assert (
                one("SELECT text FROM contact_logs")
                == "Meeting: Coffee\n\nTalked dates"
            )
        finally:
            transaction.rollback()
