# Phase 8 spec, second wave: ideas 25 to 30, then 73 and 77

The contract for the tests and code of this session. Tests are written from this file, not from the code. Ideas:
- 25: follow-up chains;
- 26: timed exam with a question map and a score per topic;
- 27: readiness per topic, weakest topic first;
- 28: activity heatmap, with no streak pressure;
- 29: search across all topics with filters such as `tier:core is:shaky`;
- 30: a printable cheat sheet per topic.

Session B (ideas 73 and 77, and the Anki import check) has its own part at the end of this file.

User decisions (2026-11-28):
- Follow-up chains run in quiz rounds and mock interviews only. Learn keeps its fold with every follow-up.
- Timed exam ratings count for spaced review. They are saved once, when the exam ends.
- The exam's time limit is picked from 15, 30 or 60 minutes, 30 by default.
- The heatmap counts from this version on; nothing is guessed from older progress.
- Ready means known and not due for review, over each topic's Core and Standard questions.

Rules from earlier specs still apply (`docs/phase2-spec.md`, `docs/phase6-spec.md`, `docs/phase7-spec.md`):
- the page works by file://;
- no browser dialogs. One exception: the cheat sheet's `Print or save as PDF` button calls `window.print()`, which the learner asked for;
- every change to saved progress goes through `update()`, which re-reads storage first, so a stale second tab never loses another tab's data;
- question ids never change;
- days are local calendar days `YYYY-MM-DD`; "today" is the browser clock's local date;
- `#mix-start` stays the first button in `#home`, and `#plan` comes right after `#today`.

Themes: the page has a Light and a Dark theme (the theme button and `localStorage['qa-bank-theme']`). Contrast cases here cover those two. New elements use the page's colour tokens, not system colour queries.

## Words used here

Words from `docs/phase7-spec.md` keep their meaning: **due order**, **seen**, **quiz round**.

- **Bank order**: the order of questions in the page, bank questions before own cards.
- **Topic order**: the order of the topic files, as on home's Topics list (`01-playwright` first, `13-live-coding` last).
- **Scope of a topic**: its bank questions with tier Core or Standard. Own cards are in no topic's scope.
- **Ready**: the question is marked `known` and is not due (no `srs` entry, or `srs.due` after today).
- **Rating**: Didn't know, Shaky or Knew it, from a quiz round, a mock interview, a timed exam or Learn's `Mark as known` and `Shaky` buttons. Unmarking a question in Learn is not a rating.
- **Long day**: a day written `D Month YYYY` in English, for example `12 November 2026`.

## Saved progress: one new key in `localStorage['qa-bank']`

`v` stays 2. Pages from before this version keep keys they do not know, so they keep this one too.

```
days: { "YYYY-MM-DD": n }     // n: integer, 1 to 1000000; ratings made on that day
```

- A missing key loads as `{}`.
- On load, an entry whose key is not a valid day, or whose value is not an integer from 1 to 1000000 (`0`, `-1`, `2.5`, `"3"`), is dropped; the other entries and keys load; no page error. A `days` that is not an object is dropped whole.
- On import, any such bad entry rejects the whole file with the damaged-file message, and storage stays unchanged.
- Reset clears it. Export carries it; import replaces it like every other key.
- Each rating adds 1 to `days[today]` (from 0 when absent), inside the same `update()` as the rating. A timed exam adds 1 per rated question when it ends.
- On each rating, entries for days more than 370 days before today are deleted. Entries for days after today (the clock was moved back) are kept.

## 25 Follow-up chains

Applies to quiz rounds and mock interviews, after the answer shows. Learn, the timed exam, the cheat sheet and the Anki export keep the follow-ups as before (Learn and the exam: the `Follow-up questions` fold with every follow-up).

- The follow-ups of a question are its `**Follow-ups:**` list items, in order. An item may hold a second paragraph or a table; it stays one step.
- In place of the `Follow-up questions` fold, `#quiz` holds `section.fu-chain` with `aria-label="Follow-up questions"`. A question with no follow-ups has no such section and no fold.
- At first the section shows follow-up 1's question only (the italic part of the item), in a `.fu-step`, with one button named exactly `Show follow-up answer`.
- Pressing it shows that follow-up's answer (the rest of the item) in that step, and adds the next step with the next follow-up's question and the button. There is never more than one `Show follow-up answer` button.
- `#fu-count` reads `Follow-up k of n`: k is the number of follow-up questions showing, n the number of follow-ups.
- After the last answer shows, there is no button, and `#fu-done` reads `That's every follow-up.`
- Showing a follow-up does not redraw the rest of the card: text typed in an editor on the card and any Run output stay.
- The rating buttons work at every step. The next question starts at step 1. Nothing about the chain is saved. There are no new keyboard keys.

## 26 Timed exam

A new quiz mode. It is not the interview date (`exam` in saved progress, `#exam-date` on home) and not the mock interview; both keep their meaning.

### Setup

- The Mode group on the Quiz setup page has four buttons, in this order: `Quiz`, `Mock interview`, `Timed exam` (`#mode-timed`), `Live-coding rehearsal`.
- In Timed exam mode, the setup page shows the same choices as Quiz mode (Topics with Topic list, Role and Job ad; Which questions; How many; Skip questions I already know), the same match count, and a `Time limit` group with buttons `#tx-min-15`, `#tx-min-30`, `#tx-min-60`, named `15 min`, `30 min`, `60 min`, with `aria-pressed`. 30 is pressed at first. The choice lives in memory only.
- The start button `#start-btn` reads `Start timed exam (N questions, M min)`. N is the same number a quiz would get; M the chosen limit. It is disabled when no question matches.
- The exam's questions are the quiz's questions, shuffled.

### During the exam

Let N be the number of questions and M the limit in minutes.

- `#tx-clock` (`role="timer"`) shows the time left as `m:ss`, rounded up to the second: `30:00` at the start, `0:01` in the last second. It is computed from the clock time, so a hidden tab or a slow timer does not make it lag.
- `nav#tx-map` (`aria-label="Question map"`) holds N buttons in exam order, with the text `1` to `N`. Button k's accessible name is `Question k, not rated`, or `Question k, Didn't know`, `Question k, Shaky`, `Question k, Knew it`. The button of the question showing has `aria-current="true"`; no other button has `aria-current`. Pressing a button shows that question.
- The question card shows the question as in a quiz (crumbs, title, starter code), then `Show answer` (the Space key works too). Once shown, the answer stays shown when the learner comes back to that question.
- After the answer shows, three buttons `Didn't know`, `Shaky`, `Knew it` rate it, as do keys 1, 2 and 3. The pressed rating has `aria-pressed="true"`, the other two `"false"`. A rating can be changed any number of times until the exam ends.
- After a rating, the next question in exam order that has no rating shows, counting on from the rated one and wrapping to the start. When every question has a rating, the rated question stays, and `#tx-done` reads `Every question is rated. Finish when you are ready.`
- `#tx-prev` (`Previous`) and `#tx-next` (`Next`) move one question; `#tx-prev` is disabled on question 1, `#tx-next` on question N.
- No confidence group, no leech banner and no follow-up chain show in the exam. The Follow-up questions fold is there, as in Learn.
- Nothing is saved during the exam.

### Ending

- `#tx-finish` (`Finish`): with every question rated, the exam ends. Otherwise `#tx-ask` shows `R questions have no rating. Finish anyway?` (`1 question has` for one) with `#tx-yes` (`Yes, finish`) and `#tx-no` (`Cancel`). Cancel hides the question and the exam goes on.
- When the time left reaches 0, the exam ends at once, without asking.
- Going to another view (a header tab, the logo, any `go()`) before the end ends the exam the same way, but shows no summary.
- A reload during the exam ends it without saving anything.
- At the end, one `update()` applies each rated question's final rating once, in exam order, as a quiz rating with no confidence pick: marks, `srs`, `sure`, `fails` and `days` change exactly as for one quiz rating of that question. A question rated three times in the exam still counts once. Questions with no rating are not changed.

### Summary

- `#tx-summary` holds:
  - `#tx-score`: `Score: K of N (P%)`. K is the number rated Knew it; questions with no rating count as not known. P = round(100 × K / N).
  - `#tx-time`: `Time used: m:ss of M min`, the time from the start to the end, at most M minutes.
  - Table `#tx-topics` with a header row and one row per topic of the exam's questions (own cards together as `My cards`): `Topic`, `Knew it`, `Shaky`, `Didn't know`, `Not rated`, `Score`. Score is round(100 × knew / questions of that topic in the exam) followed by `%`. Rows go lowest score first; ties in topic order, `My cards` last.
  - `#tx-again`: `Practise the W to work on`, W = questions rated Shaky or Didn't know or not rated. It starts a quiz round of those W questions. Absent when W is 0.
  - `#tx-new`: `New exam`, back to the setup page in Timed exam mode.

## 27 Readiness per topic

Home has a section `#ready` (`aria-label="Readiness"`, heading `Readiness`) after `#plan` and before the Topics section.

- `#ready-intro`: `Ready means known and not yet due again, counted over each topic's Core and Standard questions.`
- One `.ready-row` per topic file, 12 in all. Own cards have no row.
- For a topic: S = its scope size, R = ready questions in scope, V = seen questions in scope, readiness P = floor(100 × R / S).
- Row order, weakest first: P ascending, then V ascending, then topic order.
- Each row: `.ready-name` with the topic name; `.ready-pct` with `P% ready`, or `Not started` when V is 0; a bar `.ready-bar` with `role="img"` and aria-label `R of S ready`.
- Each row has a `Practise` button `.ready-go`, accessible name `Practise <topic name>`. It starts a quiz round of the scope questions that are not ready: take them due ones first in due order, then the rest in bank order, keep the first 20, and show those shuffled. It is disabled when every scope question is ready.
- The Topics section is unchanged.

## 28 Activity heatmap

Home has a section `#activity` (`aria-label="Activity"`, heading `Activity`) after the Topics section and before My cards.

- The grid `#heatmap` has `role="img"`; its accessible name is the text of `#activity-line`.
- It draws 26 weeks as columns, Monday to Sunday down each column. The last column is the week holding today; the first column starts on the Monday 25 weeks before that week's Monday. Days after today are not drawn, so the last column has as many cells as today's weekday number (Monday 1, Sunday 7). Cells run in date order, oldest first.
- Each drawn day is a `.hm-cell` with `data-day` (the day), `data-n` (its `days` count, `0` when absent) and `data-level`:

| n | level |
|---|---|
| 0 | 0 |
| 1 to 4 | 1 |
| 5 to 9 | 2 |
| 10 to 19 | 3 |
| 20 or more | 4 |

- Each cell's `title`: `n questions rated on <long day>`, `1 question rated on <long day>`, or `No ratings on <long day>`.
- `#activity-line`, over the drawn days only: `T questions rated on D days in the last 26 weeks.` T is the sum of their counts, D the number of drawn days with a count. `1 question` and `1 day` in the singular. With T = 0: `No ratings yet in the last 26 weeks.`
- No text in `#activity` holds the words `streak`, `in a row` or `missed`, and nothing on the page counts consecutive days.

## 29 Search across all topics

The Topics section on home gets a search field `#gsearch` (`type="search"`, accessible name `Search all topics`) under its heading, and the help line `#gsearch-help`: `Filters: tier:core, is:shaky, is:due, topic:sql. Put a minus sign (-) before a word or filter to leave it out.`

- While the field is empty (after trimming spaces), the topic list and its note show as before and `#gsearch-results` is absent or hidden.
- Otherwise the topic list and note are hidden and `#gsearch-results` shows the results. Typing updates only the results: the field keeps focus and its text.
- The query stays in memory: going to Learn and back home shows the same query and results. A reload clears it.

### Query rules

- The query is split on spaces. An empty token, or a token that is only `-`, is ignored.
- A token starting with `-` is negated: the question matches when the rest of the token does not.
- A token `key:value` whose key, ignoring case, is `tier`, `is` or `topic` is a filter. A filter with an empty value is ignored. Any other token is a word, colons included (`timeout:`, `https://playwright.dev`).
- A word matches when the question's search text contains it, ignoring case. The search text is what Learn's search looks in (the title, the shown answer and a card's company; not the hidden `Topic:` line).
- Filter values, ignoring case:

| Filter | Matches |
|---|---|
| `tier:core`, `tier:standard`, `tier:niche` | a bank question of that tier. An own card has no tier: `tier:` never matches it |
| `is:known`, `is:shaky`, `is:missed` | the question has that mark |
| `is:new` | not seen (no mark and no `srs` entry) |
| `is:due` | due today or earlier |
| `is:note` | it has a note |
| `is:sure` | a confident miss (in `sure`) |
| `is:slipping` | `fails` 3 or more |
| `is:card` | an own card |
| `topic:<v>` | the question's topic file name without its number starts with `v` (`playwright`, `sql`, `typescript`, `my-cards`), or its topic slug equals `v` (`pw-locators`) |

- Combining: filters with the same key (negated ones apart) match when any of them matches. Different keys, negated tokens and words all have to match. Example: `tier:core tier:standard is:shaky -topic:api wait` = (Core or Standard) and Shaky and not in the API topic and contains "wait".
- An unknown value for `tier` or `is` shows `#gsearch-error` (`role="alert"`): `Unknown filter tier:<value>. Use one of: core, standard, niche.` or `Unknown filter is:<value>. Use one of: known, shaky, missed, new, due, note, sure, slipping, card.`, with the value as typed. Then no results show. A `topic:` value that matches nothing just gives no results.

### Results

- `#gsearch-count`: `N questions` (`1 question`; `No question matches.` for 0).
- Up to 100 rows `.rq-row` in bank order, each with `data-id`, the title, a tier tag (not for cards) and the topic name. With more than 100 matches, `#gsearch-more` reads `Showing the first 100.`
- `#gsearch-quiz`, `Quiz these N`, starts a quiz round of all N matches, shuffled. Absent when N is 0.
- A row opens that question in Learn, with the address set to it (`#qNNNN` for a bank question).
- Learn's own search field (`#lsearch`) is unchanged and knows no filters.

## 30 Cheat sheet

- Learn's side header has a button `#sheet-open`, `Cheat sheet`, for every topic, My cards included. It opens the cheat sheet of that topic in a view `#sheet`, under the Learn tab. The address holds no `#qNNNN` while the sheet shows.
- `#sheet` shows:
  - heading `h1` `Cheat sheet: <topic name>`;
  - for bank topics, a group `aria-label="Questions"` with buttons `Core`, `Core + Standard`, `Everything` (`aria-pressed`); `Core + Standard` is pressed at first. My cards has no group and lists every card;
  - a checkbox `#sheet-traps`, `Include common traps`, checked at first;
  - `#sheet-count`: `N questions` (`1 question`);
  - `#sheet-print`, `Print or save as PDF`, which calls `window.print()` once per press;
  - `#sheet-back`, `Back to the topic`, which opens that topic in Learn.
- The choices live in memory, and the list redraws on each change.
- One `.sheet-item` (with `data-id`) per question in scope, in bank order. Each holds:
  - an `h3` with the question title as Learn shows it;
  - `.sheet-say`: the Short answer (`**Say:**`; every bank question has one), or a card's answer; nothing when a card's answer is empty;
  - `.sheet-trap`, starting `Trap:`, with the Common trap, when the question has one and the checkbox is checked;
  - `.sheet-note`, starting `My note:`, with the learner's note, when there is one.
- A sheet item has no buttons, no editor, no follow-ups and no full explanation.

### Print

When printed (CSS media `print`):
- only `#sheet` shows: the header, `#save-error`, `#home`, `#learn`, `#quiz`, `#review` and `#locators` have `display: none`;
- the sheet's controls (the Questions group, the checkbox and its label, `#sheet-print`, `#sheet-back`) have `display: none`; the heading, the count and the items show;
- the sheet's text is black (`rgb(0, 0, 0)`) on white (`rgb(255, 255, 255)`) in both themes;
- a `.sheet-item` has `break-inside: avoid`.

Test note: headless Firefox blocks inside `window.print()` (probe 2026-11-28: Chromium returned after 1 ms, Firefox had not returned after 5 s). Tests replace `window.print` with a counter in an init script before the page loads.

## Setup page fixes (user, 2026-11-28)

Found by the user while this phase ran. They change the Quiz setup page of `docs/phase6-spec.md`, section 3; that spec's selectors are renamed to match.

- **All topics.** The Topic list starts with a chip `#topic-all`, `All topics`, with `aria-pressed`. It is pressed exactly when no topic is picked, which means every topic and own cards. Pressing it clears every pick. Picking a topic unpresses it. When the picks cover every chip (every topic, and My cards when it shows), the picks are cleared, so `All topics` is pressed again. The line `None selected means all.` is gone.
- **Ad blockers.** Common ad-blocking lists hide elements whose id starts with `ad-` (seen in Chrome 158 with a blocker: `#ad-text` had `display: none` from outside the page). No id or class on the page starts with `ad-` or equals `ad`. The job-ad parts are renamed: `#src-ad` to `#src-job`, `#ad-text` to `#job-text`, `#ad-match` to `#job-match`, `#ad-result` to `#job-result`, `#ad-count` to `#job-count`, `.ad-topics` to `.job-topics`, `.ad-topic` to `.job-topic`, `.ad-topic-row` to `.job-topic-row`.
- **The paste box.** `#job-text` is at least 100 px tall and its border reaches 3:1 against the card, in Light and Dark. Its placeholder reads `Paste the job ad text here`.
- **Empty ad.** `Find topics` with nothing but spaces in the box shows `Paste a job ad into the box first.` in `#job-result` (`role="alert"`) and matches nothing.

### Failure modes (setup page)

51. `All topics` is pressed at first; picking Playwright unpresses it and the match count drops; pressing `All topics` clears Playwright and restores the full count; picking every chip one by one ends with `All topics` pressed and no topic chip pressed.
52. No element on the setup page, in every Topics source, has an id or a class starting with `ad-`.
53. `#job-text` is visible and at least 100 px tall in all three engines; its border contrast is 3:1 or more in Light and Dark.
54. `Find topics` with an empty box shows the empty-ad message and no topic list; with an ad it works as before.

## Failure modes

Each line is covered by at least one test.

### Saved progress (28)

1. Progress without `days` (phase 7 shape) loads with marks, notes, `srs`, `sure`, `fails`, `plan` and the mix unchanged; `#activity-line` reads `No ratings yet in the last 26 weeks.`
2. Bad `days` on load: `{ "2026-02-30": 3 }`, `{ <valid day>: 0 }`, `{ <valid day>: "3" }`, `{ <valid day>: 2.5 }`, and `days: [1]`. The good entries and other keys load; no page error.
3. Each of those in an import file rejects the whole file; storage stays byte-identical.
4. Export, then import into an empty page: `days` comes back equal.
5. Reset clears `days`.
6. Two tabs: tab A rates q0001 in a quiz; stale tab B then marks q0002 known in Learn. `days[today]` is 2.
7. One rating each from a quiz round, a mock interview and Learn's `Mark as known` add 1 each; unmarking in Learn leaves `days` unchanged.
8. An entry 371 days old is deleted by the next rating; an entry 370 days old and one dated tomorrow stay.

### Heatmap (28)

9. The last cell is today; the last column has today's weekday number of cells; the first cell is the Monday 25 weeks before this week's Monday. Checked on a Monday, a Wednesday and a Sunday.
10. `data-level` at the counts 0, 1, 4, 5, 9, 10, 19, 20 and 500 follows the table.
11. `#activity-line` sums only drawn days: an entry one day before the first cell is not counted; singular forms for 1 question and 1 day.
12. A cell's `title` for 0, 1 and 3 ratings.
13. No `streak`, `in a row` or `missed` in `#activity`, with an empty and a busy history.

### Follow-up chains (25)

14. Quiz on a question with 3 follow-ups: after the answer shows, only follow-up 1's question shows, `#fu-count` reads `Follow-up 1 of 3`, and no follow-up answer text is visible. Each press shows that answer and the next question; after the third press there is no button and `#fu-done` shows.
15. The same in a mock interview.
16. Learn and the timed exam show the `Follow-up questions` fold and no `.fu-chain`.
17. Text typed in a question's editor stays after `Show follow-up answer`.
18. Rating mid-chain works; the next question with follow-ups starts at step 1.
19. A question with no follow-ups has no `.fu-chain`.

### Timed exam (26)

20. Setup: the four Mode buttons in order; `30 min` pressed at first; the start text with N and M; disabled with no match.
21. The clock shows `30:00` at the start and `29:00` a minute later (controlled clock); at 30 minutes the summary shows without asking, and `#tx-time` reads `Time used: 30:00 of 30 min`.
22. Map names and `aria-current` follow ratings and navigation; after a rating the next unrated question shows, wrapping to the start; with all rated, `#tx-done` shows.
23. Changing a question's rating from Didn't know to Knew it three times leaves, after Finish, one Knew it rating: `known` set, `srs.box` 1, no `fails` entry, `days[today]` 1.
24. Unrated questions are not saved and count as not known; the score, per-topic table and order follow the rules, checked against counts computed by the test.
25. Finish with unrated questions asks; Cancel keeps the exam going with its ratings; Yes ends it.
26. Going home mid-exam saves the ratings given so far; no summary shows afterwards on the Quiz tab.
27. Nothing is saved before the end (storage byte-identical after rating two questions); a reload mid-exam saves nothing.
28. No `How sure are you?` group and no `.leech` banner, even on a question with `fails` 3.
29. Two tabs: tab A rates q0001 in a quiz; stale tab B finishes an exam rating q0002. Storage holds both ratings.
30. `#tx-again` starts a quiz round of exactly the to-work-on questions.

### Readiness (27)

31. With seeded progress, each row's `P% ready`, bar label and order match counts computed by the test from `topics/` tiers; own cards add no row and do not count.
32. A known question due today is not ready; known and due tomorrow is ready.
33. A topic with nothing seen reads `Not started`; among topics with equal P, fewer seen comes first.
34. `Practise` starts a round of at most 20 not-ready scope questions, due ones included first; it is disabled when every scope question is ready.

### Search (29)

35. `tier:core is:shaky` lists exactly the Core questions marked Shaky.
36. Same key is OR, different keys AND; `-is:known` and `-topic:api` exclude; `Tier:CORE` works.
37. A word with a colon (`timeout:` or a URL) is text, not a filter, and finds questions containing it.
38. `is:bogus` and `tier:gold` show the alert text and no rows; `topic:zzz` shows `No question matches.` without an alert.
39. More than 100 matches: 100 rows, `#gsearch-more`, and `Quiz these N` with the full N.
40. Typing keeps focus; clearing the field shows the topic list again; the query survives a trip to Learn and back.
41. A row opens the question in Learn with `#qNNNN` in the address.
42. `is:card` lists only own cards; `tier:core` lists no own card.

### Cheat sheet (30)

43. Playwright sheet: `Core + Standard` lists every Core and Standard question of the topic in bank order; `Core` and `Everything` change the list and `#sheet-count`.
44. Unchecking `Include common traps` removes every `.sheet-trap`; a note shows as `My note: …`.
45. A live-coding task's item shows its Short answer, not its starter code, follow-ups or full explanation; items hold no button, textarea or `details`.
46. My cards sheet lists every card and no Questions group.
47. `#sheet-print` calls `window.print` once per press; `#sheet-back` returns to the topic in Learn.
48. Print media: everything but the sheet and its heading, count and items has `display: none`; text black on white in the Dark theme; `.sheet-item` has `break-inside: avoid`.

### Screen and contrast

49. On a 390 px screen (tag `@narrow`): `#ready`, `#activity`, search results, `#tx-map` with 50 questions and `#sheet` cause no sideways scroll.
50. `.ready-pct`, `#activity-line`, `#gsearch-count` and `#tx-clock` reach 4.5:1 against the background behind them, in Light and Dark.

## Page parts the tests use

| Part | Selector or name |
|---|---|
| Follow-up chain | `#quiz section.fu-chain`, `.fu-step`, button `Show follow-up answer`, `#fu-count`, `#fu-done` |
| Timed exam setup | `#mode-timed`, `#tx-min-15`, `#tx-min-30`, `#tx-min-60`, `#start-btn` |
| Timed exam | `#tx-clock`, `#tx-map` (buttons `Question k, …`), `#tx-prev`, `#tx-next`, `#tx-finish`, `#tx-ask`, `#tx-yes`, `#tx-no`, `#tx-done` |
| Exam summary | `#tx-summary`, `#tx-score`, `#tx-time`, `#tx-topics`, `#tx-again`, `#tx-new` |
| Readiness | `#ready`, `#ready-intro`, `.ready-row`, `.ready-name`, `.ready-pct`, `.ready-bar`, `.ready-go` |
| Heatmap | `#activity`, `#heatmap`, `.hm-cell[data-day][data-n][data-level]`, `#activity-line` |
| Search | `#gsearch`, `#gsearch-help`, `#gsearch-results`, `#gsearch-count`, `#gsearch-error`, `#gsearch-more`, `#gsearch-quiz`, `#gsearch-results .rq-row[data-id]` |
| Setup page | `#topic-all`, `#src-job`, `#job-text`, `#job-match`, `#job-result`, `#job-count`, `.job-topics`, `.job-topic` |
| Cheat sheet | `#sheet-open`, `#sheet`, group `Questions`, `#sheet-traps`, `#sheet-count`, `.sheet-item[data-id]`, `.sheet-say`, `.sheet-trap`, `.sheet-note`, `#sheet-print`, `#sheet-back` |

# Session B: ideas 73 and 77, and the Anki import check

Ideas:
- 73: share a set of questions by link;
- 77: Copy prompt for any chat: the question, the model answer and the learner's answer in one text.

User decisions (2026-11-29):
- The share button lives in the results of the search across all topics only: any set is a search away.
- A shared link opens a list with a Quiz button. Nothing starts by itself.
- Where no answer was typed, the prompt ends with a fill-in line.
- The Anki import is checked in CI against the oldest Anki the button names and the newest.

The rules at the top of this file still apply (file://, no browser dialogs, `update()`, ids never change).

## 73 Share by link

The hosted copy's address is `https://bartech-lab.github.io/qa-interview-bank/` (below: SITE). A shared link always starts with SITE, also from a page opened as a file: a file path means nothing on another computer. Tests take the part from `#set=` on and open it on the page under test.

### The link

`SITE + '#set=' + parts`. The set's ids, sorted by number, are written as comma-separated parts: a run of two or more consecutive numbers as `qAAAA-qBBBB`, any other id alone as `qNNNN`. Example: q0001, q0002, q0003, q0005, q0007, q0008 give `q0001-q0003,q0005,q0007-q0008`.

### Sharing

- When the search has matches, `#gsearch-results` holds `#gsearch-share`, `Share these N`, beside `#gsearch-quiz`. N counts bank questions among the matches.
- Own cards are private and never go into a link. When the matches hold K own cards, `#gsearch-share-note` reads `Your own cards stay in this browser: K left out of the link.` (`1 left out` reads the same). With no bank question among the matches there is no `#gsearch-share`; the note still shows.
- Pressing `#gsearch-share` shows `#share-link`, a read-only text field with accessible name `Link to these questions`, holding the link of the N bank questions, with its text selected. The page also tries to put the link on the clipboard. `#share-status` (`role="status"`) then reads `Link copied.`, or `Copy the link above.` when the clipboard refused or is missing.
- Typing in the search field redraws the results; the link field goes away with them.

### Opening a link

The address `#set=…` opens view `#shared`, on load and on a later address change (`hashchange`). The Learn tab shows as current.

- Reading: the text after `#set=` is URL-decoded first (some chat apps write `,` as `%2C`), then split on commas. A part `qNNNN` is one id. A part `qAAAA-qBBBB` with AAAA ≤ BBBB is every number from AAAA to BBBB. Any other part is ignored, `q0010-q0005` included. Ids that repeat count once.
- Known ids are the bank questions of this page; other ids read from the link are missing.
- The address is rewritten to `#set=` plus the link form of every id read (known and missing), replaced, not pushed. A reload opens the same list.
- `#shared` shows:
  - heading `h1` `Shared questions`;
  - `#shared-count`: `N questions` (`1 question`), N the known ids;
  - one `.rq-row` per known id, with `data-id`, in bank order; the same row as the search results (title, tier tag, topic name); pressing it opens that question in Learn, the address `#qNNNN`;
  - `#shared-quiz`, `Quiz these N`, starting a quiz round of exactly those N questions, shuffled;
  - `#shared-missing`, only when M ids are missing: `M questions in the link are not in this version of the bank.` (`1 question in the link is not in this version of the bank.`);
  - `#shared-home`, `All topics`, going home.
- No known id (an empty set, only missing ids, only ignored parts): `#shared-empty` reads `This link holds no questions this page knows.`; no rows, no `#shared-quiz`, no `#shared-count`.
- Going to another view (a tab, the logo, `#shared-home`) clears the address as before.
- Opening and sharing save nothing. Both work with storage blocked.

## 77 Copy prompt

### Where

Everywhere the answer of a question shows (Learn, a quiz round, a mock interview, the timed exam, own cards in Learn), the answer ends with a button `.prompt-btn`, `Copy prompt for a chat`. In a quiz round, mock or exam it appears only once the answer shows. The cheat sheet and the Anki file hold no such button and no text `Copy prompt`.

Pressing it shows, under the button, a read-only text box `.prompt-text` (accessible name `Prompt for a chat`) holding the prompt, with its text selected, and tries the clipboard. `.prompt-status` (`role="status"`) reads `Prompt copied. Paste it into any chat.`, or `Copy the text above.` when the clipboard refused or is missing. Pressing again builds the prompt again from what is on the card now. Nothing is sent anywhere: no network request.

### The prompt

Markdown is kept as written in `topics/`: chats read it. Blocks are separated by one empty line. Each block is a label line and the text under it; a block whose text is empty is left out. In this order:

```
I am practising for a QA job interview. Compare my answer with the model answer below. Tell me what I got right, what is missing or wrong, and how to say it better in an interview. Keep it short.

Question:
<the question title>

Given:
<the Starter part, else the What you receive part>

Model answer:
<the text before the first labelled part, the Say part and the In the slot part, each that is not empty, joined by one empty line>

Common trap:
<the Trap part>

Full explanation:
<the Full process part>

My answer:
<see below>
```

- Parts are as the page reads them: a labelled part starts at a line beginning with its bold label (`**Say:**`, `**Starter:**`, `**What you receive:**`, `**In the slot:**`, `**Trap:**`, `**Full process:**`, `**Follow-ups:**`, `**Source:**`) and runs to the next such label. Its text is trimmed. The text before the first label leaves out the `Topic:` line and is trimmed.
- Follow-ups and Source are not in the prompt.
- An own card: Question is the card's question, Model answer the card's answer; it has no other blocks than those two and My answer.
- The text ends with the My answer text and no newline after it.

My answer is the first of these that applies, trimmed:
1. In a mock interview: the answer the learner typed, when not blank.
2. On a card with a code editor: the editor's code, when it differs from the starter code.
3. On a card with a prediction box (`What does this print?`): its text, when not blank.
4. Otherwise `(write your answer here)`.

## Anki import check (CI)

What Anki's engine was seen to do (PyPI `anki`, imports run from Python on 2026-11-29):
- 2.1.54, 2.1.55, 2.1.57, 2.1.66, 23.10, 24.6.3, 25.2.7, 25.7, 25.7.1, 25.7.2: every row becomes one Basic note with the file's GUID; importing the same file again adds nothing and reports each row as unchanged (Anki's log calls it `duplicate`); an edited answer updates that note. But the deck in `#deck:` is not created: when it does not exist, the cards go to `Default`. When a deck named `QA Interview Bank` exists, they go there.
- 25.7.3, 25.7.4, 25.7.5, 25.9, 26.5, 26.9.4: the same, and the deck is created.
- A row with a GUID matches only by GUID (Anki source `rslib/src/import_export/text/import.rs`, `find_duplicates`). A page that made new GUIDs for each download would double the notes on the second import: seen, 2,114 notes after two imports of 1,057.

So the button's tip reads: `A text file for Anki: File, Import. Anki 25.7.3 or newer files the cards under the deck QA Interview Bank; Anki 2.1.54 to 25.7.2 needs that deck made first. Importing a newer file updates the cards already there.`

### The check

- `tools/anki_download.mjs <out>` saves the file from `Download for Anki` on the built page (Chromium, file://, a fresh browser profile).
- `tools/anki_import_check.py <file> [--deck-first]` imports into a fresh collection, three times, and exits non-zero unless:
  1. the file: new notes = rows = notes in the collection; the note GUIDs are the file's GUIDs; every card is in `QA Interview Bank`; every note is `Basic`; note `qib-q0001` has the Front, Back and tags of its row;
  2. the same file again: no new note, every row reported unchanged, the same note ids as after import 1;
  3. a copy with `qib-q0001`'s Back edited: no new note, exactly 1 updated, the same note ids, and that note holds the edited Back.
- `--deck-first` makes the deck `QA Interview Bank` before import 1, as the tip asks of Anki before 25.7.3.
- `--break-guids` gives imports 2 and 3 new GUIDs. The check must fail then; it is run by hand to see that it can catch duplicates.
- CI job `anki` in `.github/workflows/ci.yml` runs it against Anki 2.1.54 with `--deck-first`, 25.7.3, and the newest release, pinned (26.9.4). The job is in the CI workflow, so the Pages deploy waits for it too.

## Failure modes (session B)

Each line is covered by at least one test. The Anki lines are covered by the CI job.

### Share (73)

55. A search with matches shows `Share these N` with N the matches; pressing it shows `#share-link` holding SITE + `#set=` + the link form of the result rows' ids, and `#share-status` reads one of its two texts.
56. The link form: opening `#set=q0001,q0002,q0003,q0005,q0007,q0008` rewrites the address to `#set=q0001-q0003,q0005,q0007-q0008`; `#set=q0003,q0001,q0003` to `#set=q0001,q0003`.
57. A search matching every bank question (`tier:core tier:standard tier:niche`) shares all of them; the link, opened on a fresh page, lists every bank question in bank order.
58. With 2 own cards among the matches, N counts only bank questions and the note reads `… 2 left out of the link.`; `is:card` alone shows the note and no `#gsearch-share`.
59. Opening a link on a fresh page: `#shared` shows the heading, count and rows in bank order with exactly the set's ids; the Learn tab is current; `Quiz these N` starts a round of exactly those questions; a row opens Learn at `#qNNNN`.
60. `#set=q0001,q9999,abc,q0010-q0005,q0003` lists q0001 and q0003, `#shared-missing` reads the singular text, the address becomes `#set=q0001,q0003,q9999`. `#set=q9990-q9999` and `#set=` show `#shared-empty` and no quiz button.
61. `%2C` between ids works like a comma.
62. A reload keeps the list; the logo and `#shared-home` go home and clear the address; changing the address from `#q0001` to `#set=…` on an open page opens the list.
63. Opening a link, sharing and starting its quiz leave storage byte-identical; with storage blocked a link opens with no page error.

### Copy prompt (77)

64. Learn, a bank question with Say, Trap and Full process and no starter: the prompt equals the text built by the test from `topics/` with the rules above, ending `My answer:\n(write your answer here)`.
65. A live-coding task with starter code: Given is the Starter part; untouched, My answer is the fill-in line; after the code in the editor is changed, My answer is that code.
66. A mock interview with a typed answer: My answer is that text. A blank typed answer gives the fill-in line.
67. A quiz round: no `.prompt-btn` before the answer shows; one after.
68. An own card: only the Question, Model answer and My answer blocks; a card with an empty answer has no Model answer block.
69. Pressing the button makes no network request and causes no page error, also when the clipboard refuses.
70. The cheat sheet has no `.prompt-btn`; no row of the Anki file holds `Copy prompt`.

### Screen and contrast (73, 77)

71. On a 390 px screen (tag `@narrow`): `#shared` with 50 rows, the search results with the link field, and a Learn question with the prompt box cause no sideways scroll.
72. `#share-status`, `.prompt-status`, `#shared-count` and `#shared-missing` reach 4.5:1 against the background behind them, in Light and Dark.

### Anki import (CI)

73. Each Anki version in the job: the three imports pass the check above.
74. `--break-guids` makes the check fail (seen by hand when the check was written).

## Page parts the tests use (session B)

| Part | Selector or name |
|---|---|
| Share | `#gsearch-share`, `#gsearch-share-note`, `#share-link` (`Link to these questions`), `#share-status` |
| Shared list | `#shared`, `h1` `Shared questions`, `#shared-count`, `#shared .rq-row[data-id]`, `#shared-quiz`, `#shared-missing`, `#shared-empty`, `#shared-home` |
| Copy prompt | `.prompt-btn`, `.prompt-text` (`Prompt for a chat`), `.prompt-status` |
