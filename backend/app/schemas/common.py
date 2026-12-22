"""Building blocks shared by request/response schemas."""

import uuid
from typing import Annotated, Any, ClassVar

from pydantic import BaseModel, ConfigDict, StringConstraints, model_validator


def trimmed(max_length: int) -> Any:
    """A required string: surrounding whitespace removed, then 1..max_length."""
    return Annotated[
        str,
        StringConstraints(strip_whitespace=True, min_length=1, max_length=max_length),
    ]


# On create bodies: the id the client picked (services/replay.py). Optional.
type ClientId = uuid.UUID | None


class PatchModel(BaseModel):
    """Base for PATCH bodies. Omitted fields are left alone (exclude_unset).
    Sending null is a 422 unless the field is listed in ``nullable`` (e.g. a
    task's due date can be cleared, a space's name can't).
    """

    model_config = ConfigDict(extra="forbid")
    nullable: ClassVar[frozenset[str]] = frozenset()

    @model_validator(mode="before")
    @classmethod
    def _reject_nulls(cls, data: Any) -> Any:
        if isinstance(data, dict):
            for name, value in data.items():
                if value is None and name not in cls.nullable:
                    raise ValueError(f"{name} cannot be null")
        return data

    def changes(self) -> dict[str, Any]:
        return self.model_dump(exclude_unset=True)


class OrderIn(BaseModel):
    """Full ordered id list for a reorder endpoint (PROPOSAL §2 conventions)."""

    ids: list[uuid.UUID]
