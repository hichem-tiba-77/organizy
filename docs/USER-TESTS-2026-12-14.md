# User tests on the sandbox (2026-12-14)

Step 8 of the test plan (`docs/REVIEW-2026-12-14.md`). Three `user-tester` subagents used the sandbox (fake data) in parallel, each as a persona, mainly on a phone viewport (412×915), in light and dark themes. All data they created (`UT ` prefix) was deleted. No console errors and no unexpected failed requests.

| Persona | Tasks | Result |
|---|---|---|
| Club president | space + departments, weighted steps, waiting with late nudge, member with birthday, pin + check on Today, Back | 6/6 done (2 with trouble) |
| Student before a cloud exam | daily and Mon/Wed/Fri recurring tasks, end date, pinned step, move unfinished + Undo, ideas → task, desktop shortcuts | 6/6 done (1 with trouble) |
| Community manager | full contacts (phones, Instagram link, job, family, tags, custom field), past contact log, search by company/role, quick actions, delete person kept as text, share target | 6/6 done (1 with trouble) |

## Reported but checked: not app bugs
| Report | Check | Verdict |
|---|---|---|
| Back doesn't close New space / New person / Quick add sheets | The testers used Playwright's `page.goBack()` (a history step). On Android, Chrome sends the Back gesture to the sheet's `CloseWatcher` first (`src/lib/back-to-close.ts`), which history steps skip | Test artifact. Confirm on the real phone. Desktop only: the browser's Back button can leave Quick add open over the previous page (see 8) |
| A deleted idea comes back if you leave within ~6 s | Pending deletes are sent with `keepalive` on `pagehide` and when the tab is hidden (`src/lib/deferred.ts`). A script that left the page, hid the tab, and closed it: the idea was deleted on the server every time | Works as designed (delete with Undo, decision 27). The tester closed its browser without page events |
| `/ideas?text=` share link does nothing | The manifest's share target uses `share_text`; with it the idea is prefilled and saved | Works for real Android sharing. Accepting `text` too is optional |

## Real findings, most useful first
1. **Quick add ignores the space you're in** (N and the phone + button on a space page pick the first space). A task silently lands in the wrong space. Use the current space as the default.
2. **A task added from Today isn't on Today.** Pin it to the day being viewed (or offer a switch).
3. **"Make it a task" shows an empty title** (the idea text is only a placeholder). Fill the box with the idea's text.
4. **The space page hides late nudges.** Task cards show only "Waiting", not "Late" or the nudge date (Home does).
5. **Tag filter shows "Olives" twice** (one like, one dislike), and the matching tag hides behind "+1". Group options as Likes / Dislikes / Hobbies.
6. **Checking a pinned task on Today finishes the whole task** with steps still open (spec-correct). Say "2 steps still open" in the toast.
7. **"Pin to today" never shows that it's pinned.** Make it "Pinned ✓" or "Unpin".
8. **Quick add stays open after a route change** (desktop Back button). Close it on navigation.
9. **Weekly repeat defaults to Mon–Fri**; the Algerian work week is Sun–Thu (`WEEK_START=sunday`). Follow the configured week.
10. **Weekday toggles have no `aria-pressed`** (screen readers can't tell on/off).
11. **Ctrl+K "New idea" needs two Enters.**
12. **Quick add "Waiting on someone" opens its fields below the fold**; scroll them into view. Quick add from a person's page doesn't preselect that person.

## Polish
- Long task titles are cut mid-word; the job line on people cards loses the company ("Reels editor at UT…").
- No Instagram button on people cards (only on the person page).
- A new phone is listed after the email in Contacts.
- On Ideas, the bottom bar highlights "Spaces".
- Future days show the weekday twice in the Today header; the date chip of a day with a due task has no dot.
- Toasts cover the last Today item and the "Move unfinished" button.
- A long space name wraps to 3 lines next to the progress ring.
- The task sheet doesn't show that a step is pinned; Quick add "Idea" doesn't focus the text box.

## What testers liked
Weighted progress and auto status are right and live; recurring rules (weekdays, end date) are exact; waiting on an organisation with red "Late" on Home is clear; delete dialogs say exactly what happens; Undo everywhere; messy Instagram links become clean handles; dark mode looks designed, not inverted.

## Wishes (product ideas)
- Event date on a task, so it shows on Today on the day with its open steps.
- Exam countdown / study streak on a space header.
- Instagram DM quick action on every card; a follow-up reminder straight from a contact-log entry.
