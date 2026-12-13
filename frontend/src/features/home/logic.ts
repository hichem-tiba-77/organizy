// Home: pure helpers for the dashboard view.

/**
 * One line for the date sections that are empty, so they don't each take a
 * heading and push Waiting down the screen. null when none is empty.
 */
export function nothingDue(counts: {
  overdue: number;
  today: number;
  week: number;
}): string | null {
  const none = {
    overdue: counts.overdue === 0,
    today: counts.today === 0,
    week: counts.week === 0,
  };
  if (none.overdue && none.today && none.week)
    return "Nothing due this week. 🎉";
  if (none.today && none.week) return "Nothing due today or later this week.";
  const parts = [
    none.overdue && "overdue",
    none.today && "due today",
    none.week && "due later this week",
  ].filter(Boolean);
  return parts.length ? `Nothing ${parts.join(" or ")}.` : null;
}
