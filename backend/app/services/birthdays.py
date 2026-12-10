"""Birthday dates. Pure functions; "today" always comes from the caller's Clock.

- Feb 29 falls on Feb 28 in non-leap years.
- The next birthday is the first occurrence on or after today (year-end wrap).
- "Upcoming" means today through today + days; the age is the age they turn.
"""

import calendar
from datetime import date, timedelta


def birthday_in_year(day: int, month: int, year: int) -> date:
    if month == 2 and day == 29 and not calendar.isleap(year):
        return date(year, 2, 28)
    return date(year, month, day)


def next_birthday(day: int, month: int, *, today: date) -> date:
    this_year = birthday_in_year(day, month, today.year)
    if this_year >= today:
        return this_year
    return birthday_in_year(day, month, today.year + 1)


def upcoming_birthday(
    day: int, month: int, year: int | None, *, today: date, days: int
) -> tuple[date, int | None] | None:
    """(date, age turning) if the next birthday is within [today, today+days]."""
    upcoming = next_birthday(day, month, today=today)
    if upcoming > today + timedelta(days=days):
        return None
    age = upcoming.year - year if year is not None else None
    return upcoming, age


def is_birthday_on(day: int, month: int, on: date) -> bool:
    return birthday_in_year(day, month, on.year) == on
