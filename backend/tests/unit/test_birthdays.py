"""Birthday dates (SPEC People, PROPOSAL §2 Birthdays and decision 20)."""

from datetime import date

import pytest

from app.services.birthdays import birthday_in_year, next_birthday, upcoming_birthday


def test_feb_29_is_feb_28_in_non_leap_years():
    assert birthday_in_year(29, 2, 2027) == date(2027, 2, 28)
    assert birthday_in_year(29, 2, 2028) == date(2028, 2, 29)


def test_next_birthday_is_today_when_it_is_today():
    assert next_birthday(10, 12, today=date(2026, 12, 10)) == date(2026, 12, 10)


def test_next_birthday_wraps_to_next_year():
    assert next_birthday(9, 12, today=date(2026, 12, 10)) == date(2027, 12, 9)
    assert next_birthday(2, 1, today=date(2026, 12, 30)) == date(2027, 1, 2)


def test_next_feb_29_birthday():
    assert next_birthday(29, 2, today=date(2027, 1, 10)) == date(2027, 2, 28)
    assert next_birthday(29, 2, today=date(2027, 3, 1)) == date(2028, 2, 29)


@pytest.mark.parametrize(
    ("day", "month", "year", "today", "expected"),
    [
        (12, 12, 2000, date(2026, 12, 10), (date(2026, 12, 12), 26)),
        (10, 12, None, date(2026, 12, 10), (date(2026, 12, 10), None)),
        (17, 12, 2000, date(2026, 12, 10), (date(2026, 12, 17), 26)),  # day 7 counts
        (18, 12, 2000, date(2026, 12, 10), None),  # day 8 is out
        (2, 1, 2001, date(2026, 12, 30), (date(2027, 1, 2), 26)),  # year-end wrap
        (9, 12, 2000, date(2026, 12, 10), None),  # yesterday: next is a year away
    ],
)
def test_upcoming_birthday_within_7_days(day, month, year, today, expected):
    # The age shown is the age they are turning.
    assert upcoming_birthday(day, month, year, today=today, days=7) == expected
