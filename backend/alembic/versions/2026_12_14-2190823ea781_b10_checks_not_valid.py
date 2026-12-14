"""B10: CHECKs for rules the API already enforced, added NOT VALID

Postgres then checks every new INSERT/UPDATE but does not scan existing rows,
so this upgrade can never fail on real data written before the rule. To also
validate old rows later: ALTER TABLE ... VALIDATE CONSTRAINT <name>.

Revision ID: 2190823ea781
Revises: 8a2c4eb9fcec
Create Date: 2026-12-14 18:27:38.176346

"""

from collections.abc import Sequence

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "2190823ea781"
down_revision: str | Sequence[str] | None = "8a2c4eb9fcec"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# (table, constraint name, condition): names follow the ck_<table>_<name>
# naming convention, the same names the models declare.
CHECKS = (
    (
        "events",
        "ck_events_end_not_before_start",
        "end_time IS NULL OR end_time >= start_time",
    ),
    (
        "person_family",
        "ck_person_family_not_linked_to_self",
        "linked_person_id IS NULL OR linked_person_id <> person_id",
    ),
    (
        # One way only: deleting the task clears the link (SET NULL) and the
        # idea stays converted.
        "ideas",
        "ck_ideas_task_link_means_converted",
        "converted_task_id IS NULL OR status = 'converted'",
    ),
)


def upgrade() -> None:
    for table, name, condition in CHECKS:
        op.execute(
            f"ALTER TABLE {table} ADD CONSTRAINT {name} CHECK ({condition}) NOT VALID"
        )


def downgrade() -> None:
    for table, name, _ in CHECKS:
        # op.f(): the name is final (no second ck_<table>_ prefix).
        op.drop_constraint(op.f(name), table, type_="check")
