"""Which dates a recurrence rule matches (SPEC "Recurring tasks", PROPOSAL §2)."""

from datetime import date, timedelta

import pytest

from app.services.recurrence import Rule, occurrences_between, occurs_on


def _days(start: date, count: int) -> list[date]:
    return [start + timedelta(days=i) for i in range(count)]


def test_daily_matches_every_day():
    rule = Rule("daily")
    assert all(occurs_on(rule, d) for d in _days(date(2026, 12, 1), 40))


def test_weekdays_use_iso_numbers():
    rule = Rule("weekly", weekdays=(1, 3, 5))  # Mon, Wed, Fri
    week = _days(date(2026, 12, 7), 7)  # Mon 7 .. Sun 13
    assert [occurs_on(rule, d) for d in week] == [
        True,
        False,
        True,
        False,
        True,
        False,
        False,
    ]


def test_a_single_weekday_is_weekly():
    rule = Rule("weekly", weekdays=(7,))  # Sundays
    matches = [d for d in _days(date(2026, 12, 1), 31) if occurs_on(rule, d)]
    assert matches == [
        date(2026, 12, 6),
        date(2026, 12, 13),
        date(2026, 12, 20),
        date(2026, 12, 27),
    ]


@pytest.mark.parametrize(
    ("month_day", "month_start", "expected"),
    [
        (15, date(2026, 12, 1), date(2026, 12, 15)),
        (31, date(2027, 2, 1), date(2027, 2, 28)),  # short February
        (31, date(2028, 2, 1), date(2028, 2, 29)),  # leap year
        (30, date(2027, 2, 1), date(2027, 2, 28)),
        (31, date(2027, 4, 1), date(2027, 4, 30)),  # 30-day month
        (31, date(2027, 1, 1), date(2027, 1, 31)),
        (29, date(2028, 2, 1), date(2028, 2, 29)),
    ],
)
def test_monthly_falls_on_the_last_day_of_short_months(
    month_day, month_start, expected
):
    rule = Rule("monthly", month_day=month_day)
    month = [d for d in _days(month_start, 31) if d.month == month_start.month]
    assert [d for d in month if occurs_on(rule, d)] == [expected]


def test_start_and_end_dates_are_inclusive():
    rule = Rule("daily", start_date=date(2026, 12, 10), end_date=date(2026, 12, 12))
    assert not occurs_on(rule, date(2026, 12, 9))
    assert occurs_on(rule, date(2026, 12, 10))
    assert occurs_on(rule, date(2026, 12, 12))
    assert not occurs_on(rule, date(2026, 12, 13))


def test_occurrences_between_lists_matching_dates():
    rule = Rule("weekly", weekdays=(1, 3, 5))
    assert occurrences_between(rule, date(2026, 12, 7), date(2026, 12, 13)) == [
        date(2026, 12, 7),
        date(2026, 12, 9),
        date(2026, 12, 11),
    ]
