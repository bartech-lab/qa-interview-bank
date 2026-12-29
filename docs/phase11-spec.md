# Phase 11 spec: checked content (gate 4 of v1.0.0), ideas 7, 104 and 46, and the review method

The contract for session E and for the content review sessions F1 to F5. Tests are written from this file and the older specs, not from the code. Rules from earlier specs still apply (`docs/phase2-spec.md` to `docs/phase10-spec.md`). No class or id that an existing test selects is renamed.

Gate 4 says: every question carries a "last verified" date and tool version, and every answer was checked against the current tool version. This file defines the line that records it (idea 7), what the page shows from it (ideas 7 and 104), the TypeScript Playground link (idea 46), and the method a review session follows.

## Words used here

- **Verified line**: the line `Verified: …` that closes a question in `topics/*.md`.
- **Tool table**: `src/tool-versions.json`, one entry per tool name, the version the bank checks against now. It is kept by hand and moves only as section 2 says.
- **Stale**: what the page calls "may be out of date" (section 3).
- **Reviewed file**: a topic file whose review row in the plan is done. Since gate 4 was met (2026-12-01) every file in `topics/` is one, and a new topic file is one from its first question.

## 1. The Verified line

Format, as the last non-blank line of a question (after the Source part, before the next `###` or `##` heading or the end of the file):

    Verified: 2026-11-30, Playwright 1.65.1, TypeScript 7.0.2

- `Verified: ` then a date `YYYY-MM-DD`, then zero or more `, <Tool> <version>` items.
- `<Tool>` is a name in the tool table, written exactly as there (case counts). `<version>` is digits and dots, one to three parts (`26`, `1.65`, `1.65.1`).
- A tool-free question (test design, soft skills) writes only the date: `Verified: 2026-11-30`.
- One line per question. It is the last line so that the rest of the question stays one unbroken slice of the file (FM32 of phase 6 reads `questions.json` bodies as slices of the topics file).

The build reads the line, removes it from the question's Markdown, and keeps it as a field. So:

| Where | What it gets |
|---|---|
| The page (`body`) | No Verified line in the text; the parsed field `verified` |
| `questions.json` | `body` as before (no Verified line); a new field `verified`: `{"date": "2026-11-30", "tools": [{"name": "Playwright", "version": "1.65.1"}]}`, or `null` for a question without the line. An added field, allowed by `docs/stability.md` |
| Release notes (`tools/release_notes.py`) | Adding or changing only the Verified line is **not** a change: Changed compares title and Markdown, and the line is not in the Markdown |
| Anki file | No change: the line is in no card field, and nothing below adds to a card (section 5) |
| Data version | The hash covers id, title, Markdown **and** `verified`, so the label names exactly what the page shows. It moves when session E adds the first lines and again in each review session. (The plan note recommended "moves once"; the hash would only move once if it ignored the field, and then two different pages could carry one label.) |

## 2. The tool table

`src/tool-versions.json`, an object of tool name to version string, for example `{"Playwright": "1.65", "TypeScript": "7.0", "Node": "26", "SQLite": "3.54"}`.

- The entry's precision says how much of a version is compared: `"1.65"` compares major and minor, `"26"` compares only the major (Node ships a minor every few weeks; being one minor behind is not out of date).
- A new tool joins the table in the commit that first names it.
- **An entry moves only together with a re-review of that tool's answers.** Raising an entry marks every answer checked with the older version as possibly out of date on the same day (Playwright ships a minor version about every month or two, and hundreds of answers name it). So the mark means "not yet checked against the version the bank now uses", and that is only true when someone then checks them. The content review sessions (F1 to F5) do not raise entries: they run and read at the table's version (Playwright 1.65.1, TypeScript 7.0.2, Node 26, SQLite 3.54.1), and the content check refuses a line above the table (section 6, rule 5). After gate 4, raising an entry is its own session: raise it, re-run and re-read every answer that names the tool, and set their Verified lines in the same release. The rhythm (maintainer's decision, 2026-11-30): from early 2027, one topic file is re-reviewed each month, in the order of the content review table; that monthly review is also when a table entry may move, for the tools of that file's answers. This spreads the Verified dates, so the bank never turns out of date all at once.
- Vitest and React joined the table on 2026-12-01 (maintainer's decision), at the versions the F2 review ran (Vitest 5.1.2, React 19.3.1); the answers that review ran on them name them. Jest, Supertest, Stryker, pytest, Python, Java and C# stay out of the table: their answers carry the date alone and are re-checked at their file's monthly re-review, not marked out of date by version.
- The build puts the table into the page (as it puts the data version).

## 3. What the page shows (idea 7)

Under the Sources line of every bank question that has a Verified line, in the answer view (Learn, Quiz, Review, Mock, the shared list: everywhere `answer()` draws):

- A line `Verified 2026-11-30 with Playwright 1.65.1 and TypeScript 7.0.2`, or `Verified 2026-11-30` without tools. Class `verified`. Three or more tools: commas, then "and" before the last.
- The date is shown as written (year-month-day), never re-parsed into a `Date` and printed in a locale.

When the question is stale, a mark right after that line, class `verified-stale`, with the `callout warn` look:

- `May be out of date: verified more than 12 months ago.` when the line names at least one tool and today (the reader's local date) is later than the date plus 12 months. A line without a tool (test design, soft skills) never ages by date: those answers do not go out of date with time, and marking them would put the note on them for no reason. On the anniversary itself it is not stale; the day after, it is. 29 February plus 12 months is 1 March.
- `May be out of date: checked with Playwright 1.64.1; the bank now checks against 1.65.` when a tool's version, cut to the precision of its table entry, is lower than the entry. One sentence per tool behind.
- Both reasons can show together, the date first.
- A tool the table does not know is never stale on the page (the content check refuses it first).

Dates are compared as numbers (year, month, day), never through `new Date('YYYY-MM-DD')`, which is midnight UTC and lands on the day before west of Greenwich.

A question without the line shows neither (that is the count the content check reports). Own cards never show either.

## 4. Checked with (idea 104)

Every runnable example shows the version it was checked with, from the same Verified line:

- A Run block in the answer (a code block with a Run button): a text `Checked with TypeScript 7.0.2 on 2026-11-30` in its button bar, class `checked-with`.
- A runnable editor task (Starter with a Run button): the same text in the editor's button bar.
- Without tools in the line: `Checked on 2026-11-30`. Without a Verified line: nothing.
- Code blocks without a Run button get no such text.

## 5. Open in TypeScript Playground (idea 46)

Every ` ```ts ` code block in an answer gets a link `Open in TypeScript Playground`, class `play-link`, `target="_blank"`, `rel="noopener"`.

- URL: `https://www.typescriptlang.org/play/#src=` followed by `encodeURIComponent(code)`, where `code` is the block's text exactly as shown (no trailing newline added or removed). The `#src=` form is documented in the Playground handbook ("URL Structures": "URLEncoded way to have the code for the editor"), next to `#code/` (lz-string). `#src=` needs no library in the page.
- The link sits in the block's button bar: beside Run when the block runs, otherwise in a bar of its own under the block.
- The Starter (the editor) gets no link; it is the learner's own text. SQL and other languages get no link.
- The build marks such a block with the fence word `play`, as it marks `run`. The Anki file drops every fence word, so it has no links. `questions.json` keeps the Markdown as written, without `play`.

## 6. The content check

`tools/content_check.py` fails (exit 1, naming file, line and id) when a question:

1. has a line starting `Verified:` that is not its last non-blank line;
2. has a Verified line that does not match the format of section 1;
3. names a date that does not exist (2026-02-30) or lies more than one day ahead (one day of room, because GitHub's clock is UTC);
4. names a tool not in the tool table;
5. names a version higher than the tool table's entry, compared at the entry's precision (the table is behind: raise it);
6. has no Verified line (every topic file is a reviewed file).

It prints how many questions have no Verified line. Rule 6 covers every question: that is gate 4's "fails on a question without the field".

A `# ` line inside a code block (a shell, YAML or Python comment) is code, not a heading: it does not end the question. A dry run with a Verified line on all 1,060 questions and every file listed found q0063 and q0267 cut short that way; with the fix, the check, the build and the browser suite passed on it (one unrelated storage flake, FM63, which then passed 40 of 40 runs alone).

Until gate 4 was met, rule 6 applied only to the files listed in `VERIFIED_FILES`, which each review session extended. Since 2026-12-01 the list is gone and rule 6 applies to every file the check reads, so a new topic file cannot skip it.

## 7. The review method (F1 to F5)

Per question, in file order:

- (a) **Run.** Every runnable block: TypeScript with `node` and `tsc` (strict, the tsconfig the file intro names), SQL on sql.js from the repository's `node_modules` (the engine the page's runner uses) with the section's seed, and Playwright code in real Playwright, in a scratch project under `tools-local/review/` (git-ignored; the real copy lives in `~/.agents/repos/qa-interview-bank/tools-local/review/`). The project pins the versions of the tool table. A block that needs the network or a paid service is marked as such, not run.
- (b) **Check claims against current docs.** Every claim that names a version, an API, a default, a limit or a behaviour is checked against the tool's current docs (Context7 first, then the question's Source link, then the release notes).
- (c) **Check the Source links.** `python3 tools/link_check.py` checks every file (it takes no file argument); run it once per session and read the rows of the session's files. Then open each Source of a reviewed question and confirm it supports the claim it is cited for. (13-live-coding has no Source lines, so the pilot did not exercise this step.)
- (d) **Fix** only what is wrong, stale or unclear, in the author's voice. Correct answers are not rewritten. A changed title goes into `tests/retitled.json` with its reason in the retitle table of `docs/phase10-spec.md`. A question no longer worth asking is listed for removal in the plan's State entry; it is removed only with the maintainer's yes.
- (e) **Set the Verified line** with today's date and the versions actually run or read. Name a tool only when the answer's point depends on it: its API, its behaviour, a default or a version. A question whose point holds without the tool gets only the date, even when a short check in it ran on Node or TypeScript (boundary values, decision tables, state transitions, pairwise): such answers do not age, and a named tool would mark them out of date after 12 months. A question with nothing to run names the versions of the docs it was checked against.

Who does what:

- **Bonsai** (`~/.agents/bin/reader`) only pre-sorts. Given one question's text, it lists the claims that name a version, an API or a default, as JSON lines. Its output is checkpointed to `tools-local/review/<file>.claims.jsonl`. Bonsai has no tools: it checks nothing.
- **Workers** (sonnet subagents, one batch of questions each) run the code and check the claims, and propose each change with its evidence: the doc link or the run output.
- **The main thread** judges every proposed change, applies it, and writes the review log.

Record per session, in the review log below: questions reviewed, answers changed (by id, with the reason), and the time and quota used. Time is wall-clock from the first to the last question. Quota is the 5-hour and 7-day percentages from `~/.local/state/claude-usage/usage.log`, before and after; no other session may run meanwhile.

The commit message lists every changed question by id with its reason.

Rules added after the pilot (session E):

- **Own knowledge is not a check.** Every claim needs a doc page, a source file or a run as evidence, or the worker reports it as unverified, and the main thread sends it back. In the pilot, the SQL batch's first pass left about 20 database claims "from my own knowledge"; the second pass, with docs, found the only two content errors of the batch (q1030, q1031).
- **Other databases are checked in their own manuals.** A claim about PostgreSQL or MySQL is checked in that manual, even when the page runs SQLite. A testing-technique claim is checked in the ISTQB syllabus text, not in search snippets.
- **The file intro is one more item.** Its claims about versions and project setup are checked like a question's. The pilot found a stale version (Playwright 1.64.1) and a missing `tsconfig.json` that `tsc` needs.
- **Name only versions you can back.** A Verified line names the versions that ran, or the version a manual states on its pages (the MySQL 8.4 manual). A doc page without a version (PostgreSQL's "current") checks the claim but adds no tool to the line.
- **Batches.** About 10 to 13 questions per worker, grouped by section, four workers at a time, each in its own scratch folder with `--workers 2`. A worker's leak check sees its siblings' browsers; the main thread runs `browser-leak-check` once all workers have finished.
- **Stop rule.** A review session stops at 90% of the 5-hour window, writes its review log rows for the questions done, and the next session resumes at the first question without a row.

## Review log

| Session | File | Reviewed | Changed | Time | Quota (5-hour, 7-day) | Notes |
|---|---|---|---|---|---|---|
| E (pilot) | 13-live-coding | 45 | 5: q1015 (run version 1.64.1 to 1.65.1), q1030 (`LEFT JOIN ... IS NULL` is not always the same anti-join as `NOT EXISTS`), q1031 (SQLite returns the max row for a single `MAX`, so the trap does not show on the page's runner), q1032 (customer 4 has no orders; `ADD CONSTRAINT` is not SQLite), q1039 (Playwright refuses in-memory files over 50 MB); and the file intro (Playwright 1.65.1, the `tsconfig.json` the code needs, starters fail but not always on an assert) | Workers about 3 minutes in parallel, plus 4 minutes for the SQL batch's second pass; about 15 minutes in all with judging | 5-hour 48% to 58%, 7-day 39% to 40%; about 345,000 worker tokens, 7,700 per question. Shared with the main thread's code work and one other session, so an upper bound | Pre-sort: 439 claims in 103 s (served by Claude Haiku 5.5 through `reader`'s credits route, not Bonsai); the pilot did not measure whether the list changed a result. Everything ran: about 70 Playwright tests (Chromium, Playwright 1.65.1, including the live TodoMVC demo), every TypeScript file with `node` and `tsc`, every SQL query on sql.js |
| F1 | 01-playwright | 172 | 29 and the file intro: intro (current Playwright 1.65.1); q0001 (playwright.dev heading text changed); q0010 (a string in `toHaveText` normalizes a non-breaking space; a regex and `toHaveValue` do not); q0012 (`toBeOK` takes only an `APIResponse`); q0013 (the call log's timeout line); q0016 (`toBeInViewport` fails for clipped content); q0017 (a step has its own `timeout` option); q0023 (`locator.contentFrame()` is a waiting frame locator); q0044 and q0086 (a page from `browser.newPage()` in a worker fixture gets no `baseURL`); q0047 (`--no-deps` alone still runs every project); q0070 (a `listitem` has no name from its text); q0080 (an un-awaited locator assertion fails with "Test ended"); q0081 (the real `toBe` message); q0084 (`beforeAll` runs once per worker); q0089 (the buggy config pins only zone and locale); q0092 and q0117 (`require` of a `.har` fails in Node); q0099 (a missing HAR throws ENOENT); q0100 (an edited body file survives a re-record when the live body is unchanged); q0111 (an instant mock does not provoke the race); q0122 (Zod 4 `z.email()`; Ajv does not read an OpenAPI document); q0130 (headless runs ignore `page.pause()`); q0136 (the snapshot name holds the project name); q0137 (`setFixedTime`, not `install`, freezes the date); q0138 (Percy's Git baseline); q0149 (`@reportportal/agent-js-playwright`; Allure 3 history file); q0161 (`setOffline` does not close an open WebSocket); q0163 (more `--loop` values); q0171 (a browser per worker, a context per test) | Workers 21:02 to 21:21, 15 batches of 8 to 12, four at a time; judging and second checks in parallel | 5-hour 10% to 32%, 7-day 45% to 47% (night loop, no other session) | First attempt (20:51) ended with a WezTerm restart; restarted from q0001. Every change went through a fresh second check (night rule 4a): 37 agreed, 1 disagreed (q0163 healer, not applied, asked). The main thread did not send on 7 proposals that were correct as written (q0063, q0066, q0079, q0093, q0135, q0146, q0167) and asked about the Docker tag (q0136, q0141, q0167). Chromium only; Firefox and WebKit claims rest on docs. |
| F2 | 02-typescript-javascript, 04-sql-databases | 135 and 86 | 15 in 02: q0175 (`res.json()` is `any` in DOM typings, `unknown` in Node typings); q0185 (the TS18046 message); q0186 (narrowing in callbacks since TypeScript 5.4); q0191 (enum literal range since 5.0; `isolatedModules` and ambient const enums); q0193 (`satisfies` keeps the exact type); q0196 (`strictBuiltinIteratorReturn`; `skipLibCheck` skips your own `.d.ts`); q0197 (`paths` imports need `.js` under NodeNext); q0209 (`expect.extend` returns a typed `expect`); q0215 (`allowJs` on, `checkJs` off); q0242 (an un-awaited assertion fails with "Test ended"; what `missing-playwright-await` checks); q0268 (the count-free locator); q0277 (a wrapper is a tab stop only with `tabindex`; `inert` disables the control); q0286 (JUnit 5 and 6); q0292 (Source); q0297 (`??=` example type). 10 and the seed note in 04: seed note (MySQL `varchar(255)` email; table-level `FOREIGN KEY`); q0419 and q0420 (PostgreSQL moves a `HAVING` row filter into `WHERE`, MySQL does not); q0443 (skip scan: PostgreSQL 18, MySQL 8.0.13); q0445 (selectivity example; `42.0` casts the column, `text = 5` is an error); q0446 (`Heap Fetches`); q0459 (`GROUP_CONCAT` truncation warning); q0471 (MySQL `DATE()`; `PARTITION BY`); q0488 (MongoDB schema validation); q0490 and q0495 (Source) | 21:34 to 22:10 | 5-hour 33% to 51%, 7-day 48% to 50% (night loop, no other session) | Every change went through a fresh second check: 35 agreed, 3 disagreed (q0178 Source anchor; q0262 Jest behaviour, two lines), not applied, asked. The main thread did not send on 2 proposals that added detail to correct text (q0225, q0275). 02 joins VERIFIED_FILES; 04 has no Verified lines yet, because PostgreSQL is not in the tool table (asked). Answers on Vitest, Jest, React, Python, Java and C# carry the date alone (asked). Chromium only for browser claims. |
| F3 | 03-api, 05-testing-fundamentals | 106 and 119 | 17 in 03: q0309 (what a 202 body holds); q0317 (only HTTP/1.1 is text); q0320 (401 must send `WWW-Authenticate`); q0321 (a broken JSON string is sent JSON-encoded; use a `Buffer`); q0326 (`APIResponse` has no `allHeaders()`); q0330 (`Secure` cookies on localhost; restored sessions); q0345, q0351, q0385, q0387, q0401 (Source); q0349 (`failOnStatusCode` wording); q0350 (API `storageState` and local storage); q0353 (Postman 12 secrets, follow-up); q0358 (Bruno 3.1 `.yml`); q0359 (OpenAPI 3.2.1); q0365 (the JWT decode line threw on the signature). 18 in 05: q0502, q0504, q0505 (The Practical Test Pyramid is by Ham Vocke); q0503 (what Fowler 2021 says; the Rauch tweet); q0515 (release follow-up wording); q0520 (valid and invalid transitions); q0523 (branch coverage counts branches); q0524, q0541 (Source sections); q0528 (glossary label); q0540 (sanity is gone from the current glossary); q0551 (git hotspot command); q0583 (Zephyr names); q0588, q0594 (iOS engines in Japan since 26.2); q0602 ("many" defects); q0604 (official ISTQB page); q0606 (debugging is not testing) | 22:06 to 22:36 | 5-hour 52% to 71%, 7-day 50% to 52% (night loop, no other session) | Every change went through a fresh second check: 40 agreed, 5 disagreed (q0353 Say, q0555, q0592, q0609, q1059), not applied, asked. The main thread did not send on 7 proposals that were correct or detail only (q0326 and q0390 follow-ups, q0503 Source, q0509, q0556, q0564, q0607). Both files join VERIFIED_FILES. Answers checked against RFCs, the syllabus or vendor docs carry the date alone. Postman, Charles, Jira, Xray, TestRail and Zephyr were checked in docs only; WebKit was not launched (host libraries missing). |
| F4 | 06-framework-and-flaky, 07-ci-docker-cloud, 08-ai-testing-and-tools | 73, 86 and 66 | 10 in 06 and the file intro: intro (Playwright 1.65); q0618 (retries on CI only); q0623 (`Object.hasOwn`, not `in`; the missing-secret check); q0624 (merged blob reports show flaky tests; GitLab `artifacts: when: always`); q0630 (Serenity/JS `actorCalled`); q0660 (the reproduction needs `fullyParallel`); q0664 (ESLint `tests/**/*.ts`); q0668 (what `require-annotation-reason` checks); q0675 (runners per language); q0681 (failure screenshots are off by default); q0689 (Claude 4.7 rejects a temperature setting). 11 in 07: q0700, q0715, q0721, q0724, q0729, q0736 (Docker image tag v1.65.1-noble, maintainer's decision); q0720 (duplicate pipelines come from `rules` that match push and merge request events); q0750 (a presigned URL opens one object); q0754 (BrowserStack is not priced per minute); q0760 (`git pull` no longer merges by default); q0769 (Kibana data view). 5 in 08: q0781, q0785 (OWASP numbers carry the year); q0786 (CodeRabbit can approve a merge request); q0787 (deny rules stop the agent's file tools only); q0808 (the injection regex missed "Ignore all previous instructions") | 2026-11-30 22:38 to 2026-12-01 01:22 (batch q0745 to q0755 stalled twice; rerun in two halves after the usage pause) | 5-hour 71% to 89%, paused at 00:18, then 0% to about 10% after the reset; 7-day 52% to 55% (night loop, no other session) | Every change went through a fresh second check: 26 agreed, 1 disagreed (q0717), not applied, asked. The main thread did not send on 8 proposals that were correct as written or rested on a false premise (q0617, q0657, q0660 counts, q0707, q0708, q0729, q0788, q0827). All three files join VERIFIED_FILES. Answers on advice, process, Selenium, Cypress, Java, cloud services or AI products carry the date alone. Not run: AWS, Google Cloud, Kubernetes, BrowserStack and paid model APIs (docs only). |
| F5 | 09-mobile, 10-performance-security-a11y, 11-agile-leadership | 44, 55 and 73 | 7 in 09: q0847 (an iOS simulator and an Android emulator with Google APIs can receive pushes); q0849 (the Android 11 limit is about Wi-Fi); q0853, q0862, q0863 (VoiceOver reads the label, not the identifier); q0871 (import `expect` from Detox; Detox does not need a debug build); q0874 (Flutter web accessibility is off by default); q0881 ("the test", not "the first test"). 6 in 10: q0887 (the JMeter GUI reason is the author's, not the docs'); q0897 (coordinated omission comes from the system slowing down); q0899, q0903, q0912 (Source: the WSTG IDOR link redirects to the home page); q0916 (`<ul role="navigation">` loses the list role; the items keep listitem). None in 11 | 2026-12-01 01:25 to 01:50 | 5-hour 5% to 16%, 7-day 55% to 57% (night loop, no other session) | Every change went through a fresh second check: 15 agreed, none disagreed. The main thread did not send on 7 proposals that were wording, omissions or planned deprecations (q0864, q0855 and q0862 UiSelector, q0871 Say, q0873, q0898, q0965). All three files join VERIFIED_FILES. Answers on advice, process, Appium, Detox, Maestro, JMeter, OWASP or WCAG carry the date alone. Appium 4 (4.0.0 on 2026-11-15, 4.0.2 on 2026-11-27) was noted, not applied, and is a maintainer question. Not run: Appium, Detox, Maestro and Flutter on a device (none here), JMeter, ZAP, Burp, npm audit, Artillery; WebKit did not launch on this host. |

Not verified in the pilot:

- q1030: whether the newest PostgreSQL turns `LEFT JOIN ... IS NULL` on a `NOT NULL` column into an anti-join (a patch under review in 2026). The new text does not depend on it.
- q1033: "the standard does not allow an alias in GROUP BY". The MySQL manual says so for `WHERE` only.
- q1016: a worker restarts after a failed test. Checked in the docs, not run.
- q1028: the `page.clock` lines were checked in the docs; the same calls (`install`, `runFor`) ran in q1041. The `expect.poll` options of q1027 and the `toEqual` and `toStrictEqual` claim of q1029 were run on Playwright 1.65.1 after the workers' pass.
- q1038: pairwise testing is in the ISTQB Test Analyst syllabus, not the Foundation one.

Projection for F1 to F5 (172 to 225 questions per row): about 4 to 5 times the pilot, so roughly 40 to 50 points of the 5-hour window and 4 to 5 points of the 7-day window per row. The other files hold more claims to check in docs and less code to run, so plan on half as much again. A row still fits one session; the stop rule above covers a row that does not.

## Failure modes

Numbers continue from FM117 (`docs/phase10-spec.md`). Each FM names the file its tests go in; tests are added to the unit's existing test file.

Test data: until the review sessions end, few real questions carry a Verified line. Python tests plant topic files in a temporary folder and call `build.questions(<folder>)` and `build.questions_json(...)`, or run `tools/content_check.py` on them. Page tests plant the field on a real question through the page's global `Q` (`Q[n].verified = {...}`) and then open that question, the same way the page draws it; a test may also use a real verified question of `13-live-coding.md` once the pilot has set them.

### FM118 The build reads and strips the Verified line (`tests/tools/test_questions_json.py`)

1. A question whose last line is `Verified: 2026-11-30, Playwright 1.65.1, TypeScript 7.0.2` gets `verified` `{"date": "2026-11-30", "tools": [{"name": "Playwright", "version": "1.65.1"}, {"name": "TypeScript", "version": "7.0.2"}]}` in `questions.json`; `Verified: 2026-11-30` gets `"tools": []`; a question without the line gets `null`.
2. No `body` in `questions.json` contains a line starting `Verified:`, and every body is still a slice of its topics file.
3. A code block that prints the text `Verified: 2026-01-01` inside a question that is not last-line-verified stays in the body.

Breaks it must catch: the line kept in the body; the field dropped; the tools list built from only the first tool.

### FM119 Release notes and the data version (`tests/tools/test_release_notes.py`)

1. A question that gains only a Verified line between the tag and now is not in Changed.
2. A question whose text changes and that gains a Verified line is in Changed.
3. The data version differs between two trees that differ only in a Verified line.

Breaks it must catch: Changed comparing the raw text with the line; the data version ignoring `verified`.

### FM120 The content check (`tests/tools/test_content_check.py`)

One row per rule of section 6, each failing with the file, line and id: a Verified line followed by another non-blank line of the question; `Verified: 30.11.2026`; `Verified: 2026-02-30`; a date in 2099; `Playwrite 1.65`; Playwright `9.0` (above the table); a question without the line in a planted file named `13-live-coding.md` once it is a reviewed file. Rows that pass: `Verified: 2026-11-30`; `Node 26.13.1` against a table entry `26`; a question without the line in a file that is not reviewed. The missing count is printed.

Breaks it must catch: each rule removed or inverted; the precision rule comparing the full version (`26.13.1` > `26` would then fail wrongly).

### FM121 The Verified line and the stale mark in the page (`tests/page.spec.ts`)

Under a fixed clock (Playwright `clock`), with `timezoneId: 'America/Los_Angeles'`, on a question of `13-live-coding.md`:

1. The answer shows `.verified` under the Sources line, with the date as written and its tools.
2. Clock at the date plus 12 months, 12:00 local: no `.verified-stale`. One day later: `.verified-stale` with the 12-month sentence. One day before: none.
3. A question checked with a lower minor version than the table shows the version sentence naming both versions. The test plants it by raising an entry of the page's global object `TOOL_VERSIONS` (the tool table as the build put it in) and opening the question again; for example `Playwright` set to `1.100` against a question checked with `1.65.1`.
4. Own cards show neither.

A line without a tool shows no mark 13 months or 5 years later, while the same date with a tool does.

Breaks it must catch: the date rule applied to a line without a tool; `>=` for `>` on the anniversary; the date parsed with `new Date('YYYY-MM-DD')` (shifts a day in Los Angeles); the version compared as strings (`1.9` > `1.10`).

### FM122 Checked with (idea 104) (`tests/runner.spec.ts`)

1. A Run block in a verified question shows `.checked-with` with the question's tools and date, in its button bar.
2. A runnable editor task shows it in the editor's bar.
3. A code block without Run shows none; a question without a Verified line shows none.

Breaks it must catch: the text on every code block; the text taken from another question.

### FM123 TypeScript Playground link (idea 46) (`tests/page.spec.ts`)

1. For every `ts` block of a chosen question, the link's URL starts with `https://www.typescriptlang.org/play/#src=`, and `decodeURIComponent` of the rest equals the block's text exactly (compared with the text read from the page's `pre code`, not from the page's own encoder).
2. A code block with characters that need escaping (`&`, `#`, `%`, a newline, a quote) round-trips.
3. SQL blocks and the Starter editor have no link.

Breaks it must catch: `encodeURI` instead of `encodeURIComponent` (`#` and `&` break the link); a trailing newline added; the link on SQL blocks.

### FM124 Anki stays as it was (`tests/anki.spec.ts`)

1. The Anki file has no `Verified`, `Checked with` or `typescriptlang.org/play` text.
2. The Back field of a verified question equals the Back field the same page builds with the Verified line removed (a verified question's card does not change).

Breaks it must catch: the line left in a card field; the Playground link drawn by `md()` for every `ts` block regardless of the fence word.

## Seen failing

Each FM is run against the code with its one-line break, and must fail there. The break and the result go in the commit message.
