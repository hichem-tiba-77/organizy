"""Creates that can be sent twice (decision 41).

The phone picks the id of what it creates, so a change made offline can refer to
it before the server knows it. When an answer is lost, the phone sends the same
create again: the row is already there and is returned as it is now.
"""

import uuid
from typing import Any

from sqlalchemy.orm import Session

from app.services.errors import ConflictError


def already_created[M](
    db: Session, model: type[M], row_id: uuid.UUID | None, **parent: Any
) -> M | None:
    """The row a repeated create made before, or None for a new one. `parent`
    (e.g. task_id=...) must match: the same id elsewhere is not a repeat."""
    row = db.get(model, row_id) if row_id is not None else None
    if row is not None and any(getattr(row, k) != v for k, v in parent.items()):
        raise ConflictError("This id is already used")
    return row


def with_id(row_id: uuid.UUID | None) -> dict[str, uuid.UUID]:
    """Column values for the chosen id; empty lets the model make one."""
    return {} if row_id is None else {"id": row_id}
