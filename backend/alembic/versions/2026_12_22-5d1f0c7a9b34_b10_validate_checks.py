"""B10 follow-up: check the old rows too

The three CHECKs were added NOT VALID (2190823ea781), so rows written before
them were never looked at. This validates them; nothing in the data changes. If
a row breaks a rule the upgrade stops and changes nothing: fix that row first
(homelab/check-b10.sql lists how many there are).

Revision ID: 5d1f0c7a9b34
Revises: 2190823ea781
Create Date: 2026-12-22 04:50:00

"""

from collections.abc import Sequence

from alembic import op

revision: str = "5d1f0c7a9b34"
down_revision: str | Sequence[str] | None = "2190823ea781"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CHECKS = (
    ("events", "ck_events_end_not_before_start"),
    ("person_family", "ck_person_family_not_linked_to_self"),
    ("ideas", "ck_ideas_task_link_means_converted"),
)


def upgrade() -> None:
    for table, name in CHECKS:
        op.execute(f"ALTER TABLE {table} VALIDATE CONSTRAINT {name}")


def downgrade() -> None:
    """Nothing to undo: a validated CHECK holds the same rule."""
