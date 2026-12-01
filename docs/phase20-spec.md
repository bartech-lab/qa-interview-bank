# Phase 20 spec: dates that cannot be misread (session K)

The contract for session K. Tests are written from this file and the older specs, not from the code. Rules from `docs/phase2-spec.md` to `docs/phase11-spec.md` still apply. No class or id that an existing test selects is renamed.

## Why

Real use, 2026-11-30: the interview date field showed `mm/dd/yyyy`, while in Europe the day comes first. The browser draws `<input type="date">` from its own language; the page cannot change the field's day order. The saved value is already year-month-day (`2027-01-14`), so nothing is stored wrong.

The page keeps the built-in field and year-month-day storage (`docs/stability.md`, saved keys). It adds the chosen date beside the field, with the month written out in English and the day first: `14 January 2027` for every reader. A written-out month cannot be misread in either order, so the page needs no regional order. The plan and heatmap dates on home use the same form, as they did before this phase. Out of scope: the footer's data date (`updated 27 November 2026`), which keeps its fixed form.

## Words used here

- **Long date**: a day formatted `en-GB` with the month written out, `14 January 2027`, whatever the browser's language (maintainer, 2026-12-01). Two earlier forms were dropped: the reader's own language (d30ed3c: `14 stycznia 2027` in `pl-PL` inside an English sentence, the Buddhist year 2570 in `th-TH`) and English month names in the reader's day order (6da6263: `January 14, 2027` in `en-US`). The page is English and the written month is unambiguous, so one fixed form is enough.
- **Local day**: a date built from the year, month and day parts in local time (`new Date(y, m - 1, d)`). Never `new Date('2027-01-14')`: that is midnight UTC and shows the 13th west of Greenwich.

Checked 2026-12-01 on archpc (Playwright 1.65.1; WebKit in the Docker image): Chromium, Firefox and WebKit all format a date by the context `locale` when the page passes none, and all three show the 13th for `new Date('2027-01-14')` under `timezoneId: 'America/Los_Angeles'`. With no `locale` set, Chromium and WebKit format as `en-US` and Firefox as `en-GB` while reporting `navigator.language` `en-US`. So the tests pin the locale, and the tests in other languages check that the long date does not follow it.

## Interview date line (`#exam-line`)

Replaces the `#exam-line` rule of `docs/phase2-spec.md` ("Interview date"). E is the saved `exam`, D is its long date, N the days from today to E.

| State | Text |
|---|---|
| no date | `No interview date set` (unchanged) |
| E in 2 or more days | `Interview on D, in N days` |
| E tomorrow | `Interview tomorrow, D` |
| E today | `Interview today, D` |
| E in the past | `The interview on D has passed` |

Example, today 2026-12-01, E 2027-01-14: `Interview on 14 January 2027, in 44 days`, in every browser language.

Unchanged: `#exam-pace`, the pull-forward rules, `#exam-clear`, the field value and the saved `exam`.

## Other long dates (`src/js/home.js`)

The plan end in `#plan-title` (`The plan ended on D: …`), the plan pace in `#plan-pace` (`To finish by D: …`) and the heatmap cell titles (`N questions rated on D`, `No ratings on D`) use the same long date. They were `en-GB` before this phase and stay so.

## Tests

- The Playwright config sets `locale: 'en-GB'` for every project, so the existing date texts stay as they were on any host. A test about another language sets it with `test.use({ locale })`.
- Existing tests that assert the old `#exam-line` texts move to the table above.

## Failure modes

| FM | Case | Expected |
|---|---|---|
| FM125 | Locale `en-US`, E 2027-01-14, today 2026-12-01 | `#exam-line` reads `Interview on 14 January 2027, in 44 days`; after a reload the same |
| FM126 | Locale `en-GB`, same | `Interview on 14 January 2027, in 44 days` |
| FM127 | Locale `en-US`, timezone `America/Los_Angeles`, E 2027-01-14 | the line names 14 January, never the 13th |
| FM128 | Each row of the table (past, today, tomorrow, 2 or more days, none), `en-GB` | the exact text of the row |
| FM129 | Locale `en-US`: plan pace, plan end and a heatmap title | each names its day as `D Month YYYY` |
| FM130 | Phone width (390 px), `en-GB`, E in September (the longest month name) and 100 or more days away | the page is no wider than the screen |
| FM140 | Locales `pl-PL`, `ja-JP` (year first), `th-TH` (another calendar), E 2027-01-14 | `Interview on 14 January 2027, in 44 days` in each |

Breaks each test must fail on (one line each):

1. The long date formatted in the reader's language (`undefined`) instead of `'en-GB'` (FM125, FM127, FM129, FM140).
2. The interview line's date parsed as `new Date(E)` (UTC) instead of a local day (FM127).
3. The interview line without the date (the phase 2 wording) (FM125, FM126, FM128).
4. English month names in the reader's day order (6da6263) (FM125, FM127, FM129, FM140 `ja-JP`).

Not covered: the field's own day order in Firefox and Safari (the browser draws it; not checked).
