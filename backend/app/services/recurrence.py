"""Which dates a recurrence rule matches. Pure functions (decision 12: occurrences
are computed for the days being displayed, never pre-generated).

- daily: every day
- weekly: the listed ISO weekdays (1 = Monday ... 7 = Sunday); one weekday = weekly
- monthly: day N, or the month's last day when the month is shorter
- start_date / end_date are inclusive and optional
"""

import calendar
from dataclasses import dataclass
from datetime import date, timedelta
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from app.models import RecurrenceRule


@dataclass(frozen=True)
class Rule:
    frequency: str
    weekdays: tuple[int, ...] = ()
    month_day: int | None = None
    start_date: date | None = None
    end_date: date | None = None

    @classmethod
    def of(cls, model: "RecurrenceRule") -> "Rule":
        return cls(
            frequency=model.frequency,
            weekdays=tuple(model.weekdays or ()),
            month_day=model.month_day,
            start_date=model.start_date,
            end_date=model.end_date,
        )


def _monthly_day(month_day: int, day: date) -> int:
    return min(month_day, calendar.monthrange(day.year, day.month)[1])


def occurs_on(rule: Rule, day: date) -> bool:
    if rule.start_date is not None and day < rule.start_date:
        return False
    if rule.end_date is not None and day > rule.end_date:
        return False
    if rule.frequency == "daily":
        return True
    if rule.frequency == "weekly":
        return day.isoweekday() in rule.weekdays
    if rule.frequency == "monthly" and rule.month_day is not None:
        return day.day == _monthly_day(rule.month_day, day)
    return False


def occurrences_between(rule: Rule, start: date, end: date) -> list[date]:
    """Matching dates from start to end, both inclusive."""
    days = (end - start).days + 1
    return [
        day
        for day in (start + timedelta(days=i) for i in range(max(days, 0)))
        if occurs_on(rule, day)
    ]
