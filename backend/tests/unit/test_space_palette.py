from typing import get_args

from app.models.space import SPACE_COLORS
from app.schemas.spaces import SpaceColor


def test_schema_palette_matches_model_palette():
    assert get_args(SpaceColor) == SPACE_COLORS


def test_palette_has_no_status_colors():
    # Red, green and amber are reserved for overdue, done and waiting.
    assert not {"red", "green", "amber"} & set(SPACE_COLORS)
    assert len(SPACE_COLORS) == 10
