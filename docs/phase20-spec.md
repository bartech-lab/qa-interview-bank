# Phase 20 spec: dates in the reader's own format (session K)

The contract for session K. Tests are written from this file and the older specs, not from the code. Rules from `docs/phase2-spec.md` to `docs/phase11-spec.md` still apply. No class or id that an existing test selects is renamed.

## Why

Real use, 2026-11-30: the interview date field showed `mm/dd/yyyy`, while in Europe the day comes first. The browser draws `<input type="date">` from its own language; the page cannot change the field's day order. The saved value is already year-month-day (`2027-01-14`), so nothing is stored wrong.

The page keeps the built-in field and year-month-day storage (`docs/stability.md`, saved keys). It adds the chosen date, with the month written out, in the reader's language, beside the field. The plan and heatmap dates on home follow the reader's language too. Out of scope: the footer's data date (`updated 27 November 2026`), which keeps its fixed form.

## Words used here

- **Reader's language**: the browser language the page sees (`navigator.language`; in tests the context `locale`). The page reads its day order from `Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'numeric', year: 'numeric' }).formatToParts(…)`.
- **Long date**: a day with the English month name, in the reader's day order (maintainer, 2026-12-01: the page is English, and the order is what the field gets wrong). When the reader's numeric date puts the month before the day, it is formatted as `en-US` (`January 14, 2027`), otherwise as `en-GB` (`14 January 2027`). So `pl-PL` and `de-DE` read `14 January 2027`, `en-US` and `ja-JP` (`2027/1/14`) `January 14, 2027`. Before this change the whole date followed the reader's language (`14 stycznia 2027` in `pl-PL`, inside an English sentence).
- **Local day**: a date built from the year, month and day parts in local time (`new Date(y, m - 1, d)`). Never `new Date('2027-01-14')`: that is midnight UTC and shows the 13th west of Greenwich.

Checked 2026-12-01 on archpc (Playwright 1.65.1; WebKit in the Docker image): Chromium, Firefox and WebKit all format the long date by the context `locale`, and all three show the 13th for `new Date('2027-01-14')` under `timezoneId: 'America/Los_Angeles'`. With no `locale` set, Chromium and WebKit format as `en-US` and Firefox as `en-GB` while reporting `navigator.language` `en-US`. So every test that reads a long date sets the locale.

## Interview date line (`#exam-line`)

Replaces the `#exam-line` rule of `docs/phase2-spec.md` ("Interview date"). E is the saved `exam`, D is its long date, N the days from today to E.

| State | Text |
|---|---|
| no date | `No interview date set` (unchanged) |
| E in 2 or more days | `Interview on D, in N days` |
| E tomorrow | `Interview tomorrow, D` |
| E today | `Interview today, D` |
| E in the past | `The interview on D has passed` |

Examples, today 2026-12-01, E 2027-01-14: `Interview on 14 January 2027, in 44 days` (`en-GB`), `Interview on January 14, 2027, in 44 days` (`en-US`).

Unchanged: `#exam-pace`, the pull-forward rules, `#exam-clear`, the field value and the saved `exam`.

## Other long dates (`src/js/home.js`)

The plan end in `#plan-title` (`The plan ended on D: …`), the plan pace in `#plan-pace` (`To finish by D: …`) and the heatmap cell titles (`N questions rated on D`, `No ratings on D`) use the same long date in the reader's language. Before this phase they were always `en-GB`.

## Tests

- The Playwright config sets `locale: 'en-GB'` for every project, so the existing date texts stay as they were on any host. A test about another language sets it with `test.use({ locale })`.
- Existing tests that assert the old `#exam-line` texts move to the table above.

## Failure modes

| FM | Case | Expected |
|---|---|---|
| FM125 | Locale `en-US`, E 2027-01-14, today 2026-12-01 | `#exam-line` reads `Interview on January 14, 2027, in 44 days`; after a reload the same |
| FM126 | Locale `en-GB`, same | `Interview on 14 January 2027, in 44 days` |
| FM127 | Locale `en-US`, timezone `America/Los_Angeles`, E 2027-01-14 | the line names January 14, never the 13th |
| FM128 | Each row of the table (past, today, tomorrow, 2 or more days, none), `en-GB` | the exact text of the row |
| FM129 | Locale `en-US`: plan pace, plan end and a heatmap title | each names its day as `Month D, YYYY` |
| FM130 | Phone width (390 px), `en-GB`, E in September (the longest month name) and 100 or more days away | the page is no wider than the screen |
| FM140 | Locales `pl-PL`, `ja-JP`, `de-DE`, E 2027-01-14 | `Interview on 14 January 2027, in 44 days`, `Interview on January 14, 2027, in 44 days`, `Interview on 14 January 2027, in 44 days` |

Breaks each test must fail on (one line each):

1. `home.js`: the long date formatted with `'en-GB'` instead of the reader's language (FM129, and FM125 if the line uses the same formatter).
2. The interview line's date parsed as `new Date(E)` (UTC) instead of a local day (FM127).
3. The interview line without the date (the phase 2 wording) (FM125, FM126, FM128).
4. The long date formatted in the reader's language instead of English (FM140: on d30ed3c `pl-PL` read `14 stycznia 2027`, `de-DE` `14. Januar 2027`, `ja-JP` `2027年1月14日`).

Not covered: the field's own day order in Firefox and Safari (the browser draws it; not checked).
