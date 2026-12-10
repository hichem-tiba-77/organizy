"""Shared `position` helpers (PROPOSAL §2: reorder endpoints get the full id list)."""

import uuid
from collections.abc import Sequence
from typing import Any, Protocol

from sqlalchemy import ColumnElement, func, select
from sqlalchemy.orm import Session

from app.services.errors import InvalidError


class Positioned(Protocol):
    id: uuid.UUID
    position: int


def next_position(db: Session, column: Any, *where: ColumnElement[bool]) -> int:
    """Max position + 1 within the group (0 for an empty group): new items go last."""
    current = db.scalar(select(func.max(column)).where(*where))
    return 0 if current is None else current + 1


def apply_order(items: Sequence[Positioned], ids: list[uuid.UUID]) -> None:
    """Rewrite positions 0..n-1: listed ids first (in that order), then the rest
    in their current order. Unknown or repeated ids are rejected.
    """
    by_id = {item.id: item for item in items}
    wanted = set(ids)
    if len(wanted) != len(ids):
        raise InvalidError("ids must not contain duplicates")
    if not wanted <= by_id.keys():
        raise InvalidError("ids contain unknown items")
    listed = [by_id[item_id] for item_id in ids]
    rest = [item for item in items if item.id not in wanted]
    for position, item in enumerate(listed + rest):
        item.position = position
