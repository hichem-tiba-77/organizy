"""Progress math (SPEC "Progress and status rules", PROPOSAL decision 9)."""

import pytest

from app.services.progress import display_progress, round_half_up_percent, step_progress


@pytest.mark.parametrize(
    ("part", "whole", "expected"),
    [
        (1, 8, 13),  # 12.5 -> 13 (Python's round() would give 12)
        (3, 8, 38),  # 37.5 -> 38
        (1, 3, 33),
        (2, 3, 67),
        (1, 2, 50),
        (0, 5, 0),
        (5, 5, 100),
        (1, 200, 1),  # 0.5 -> 1
    ],
)
def test_round_half_up_percent(part, whole, expected):
    assert round_half_up_percent(part, whole) == expected


def test_no_steps_means_zero():
    assert step_progress([]) == 0


def test_progress_is_weighted():
    # Authorization (L, done), room (M), poster (S, done), announcement (S), recap (S)
    steps = [(3, True), (2, False), (1, True), (1, False), (1, False)]
    assert step_progress(steps) == 50  # 4 / 8


def test_all_done_is_100():
    assert step_progress([(1, True), (3, True)]) == 100


def test_never_100_while_a_step_is_open():
    # 299/300 rounds to 100, but an unchecked step must keep it below 100:
    # otherwise the card says 100% while the task can still auto-complete.
    steps = [(3, True)] * 99 + [(2, True), (1, False)]
    assert step_progress(steps) == 99


@pytest.mark.parametrize(
    ("status", "cached", "expected"),
    [("done", 40, 100), ("todo", 40, 40), ("in_progress", 0, 0), ("waiting", 75, 75)],
)
def test_display_progress_is_100_when_done(status, cached, expected):
    assert display_progress(status, cached) == expected
