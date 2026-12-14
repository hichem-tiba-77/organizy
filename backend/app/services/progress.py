"""Progress math. Pure functions: no DB, no clock.

- step progress = round-half-up(done weights / total weights x 100)
- no steps -> 0; shown progress is 100 whenever the task is done
- an unchecked step keeps it at 99 at most: with many steps the rounding could
  otherwise show 100% for a task that can still auto-complete
"""

from collections.abc import Iterable


def round_half_up_percent(part: int, whole: int) -> int:
    """part/whole as a 0-100 integer, halves rounded up (1/8 = 12.5 -> 13).

    Integer arithmetic: Python's round() uses banker's rounding (12.5 -> 12)
    and floats can land just under .5.
    """
    if whole <= 0:
        return 0
    return (200 * part + whole) // (2 * whole)


def step_progress(steps: Iterable[tuple[int, bool]]) -> int:
    """Progress from (weight, done) pairs."""
    steps = list(steps)
    total = sum(weight for weight, _ in steps)
    done = sum(weight for weight, is_done in steps if is_done)
    percent = round_half_up_percent(done, total)
    if done < total:
        percent = min(percent, 99)
    return percent


def display_progress(status: str, cached: int) -> int:
    return 100 if status == "done" else cached
