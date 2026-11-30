# Phase 10 spec: stable promises (gate 1 of v1.0.0)

The contract for the tests of session D. Tests are written from this file, the older specs and the fixture files, not from the code.

Version 1.0.0 promises users that some names and meanings will not break without a major version. `docs/stability.md` lists the promises; this file says how each one is tested.

Every promise has the same shape: **existing names and meanings stay; additions are allowed.** Later sessions add a question field (session E), task kinds and saved keys (G1 to J2). So every test below:

- passes when a field, key or question is added;
- fails when an existing one is removed, renamed, or changes meaning.

Rules from earlier specs still apply (`docs/phase2-spec.md` to `docs/phase9-spec.md`). No class or id that an existing test selects is renamed.

## Words used here

- **Released**: made by the page or the assets of a GitHub release, v0.4.0 to v0.7.0. Never made by today's code.
- **Fixture**: a file in `tests/fixtures/stable/`, made by `tools/stability_fixtures.mjs` from the release assets. `SOURCES.txt` there names each release and the sha256 of its zip and `questions.json`. Fixtures are never edited by hand and never regenerated from today's page.
- **Same question**: the same id with the same title. A title may change only through the reviewed retitle table below.
- **Meaning**: what the page shows or does because of a value, as the spec that introduced it describes.

## The fixtures

The fixture maker opened each released `index.html` from file:// in Chromium with the clock at 2026-11-30 10:00 local time. It wrote this progress to `localStorage['qa-bank']`, reloaded, pressed the theme button once, and pressed Export.

| Key | Value written | Meaning (spec) |
|---|---|---|
| `known` | q0001, q0005 | marked Knew it (phase 2) |
| `shaky` | q0002 | marked Shaky (phase 2) |
| `missed` | q0003, q0004 | marked Didn't know (phase 2) |
| `notes` | q0006: `My note on q0006` | the note shows with q0006 in Learn (phase 2) |
| `code` | q1013: `// my saved code for q1013` and a newline | the editor of q1013 holds that code (phase 3) |
| `srs` | q0001 box 2, last 2026-11-20, due 2026-11-29; q0005 box 1, last 2026-11-30, due 2026-12-03 | on 2026-11-30 q0001 is due for review and q0005 is not (phase 2, phase 7 due order) |
| `exam` | 2026-12-24 | the exam line names that date (phase 2) |
| `backup` | 2026-11-01 before Export; Export sets it to 2026-11-30 | the backup line reads `Last backup: today` on 2026-11-30 (phase 2) |
| `mix` | day 2026-11-30, ids q0010 to q0014 | on 2026-11-30 the daily mix is those 5 questions (phase 2) |
| `mixSize` | 20 | the daily goal shows 20 (phase 2) |
| `locators` | `signup-1` | that drill task shows as passed (phase 4) |
| `locPage` | `billing-details` | the drill opens on that frozen page (phase 4) |
| `cards` | u001: question `My own card question`, answer `My own card answer`, company `Acme`, created 2026-11-25 | the own card shows under My cards with its company (phase 6) |
| `companies` | Acme: `Acme note` | the note of company Acme shows (phase 6) |
| `sure` | q0003 | q0003 is a confident miss (phase 7) |
| `fails` | q0004: 3 | the leech banner shows for q0004 with `3 times` (phase 7) |
| `plan` | 30 days, start 2026-11-25, base 2 | the 30-day study plan is on (phase 7) |
| `days` | 2026-11-29: 4, 2026-11-30: 2 (not in v0.4.0, which has no `days`) | `#activity-line` reads `6 questions rated on 2 days in the last 26 weeks.` (phase 8) |
| `qa-bank-theme` | the value the release wrote when its theme button was pressed once | the page opens in that theme (`<html data-theme>`) |

When a phase spec gives a key more than one visible sign, one is enough; pick the one a wrong implementation would most likely miss. Where a key has no visible sign today, the test checks that the value is unchanged in `localStorage['qa-bank']` after a page change that saves, and says so in a comment.

Files:

| File | What it is |
|---|---|
| `export-v0.4.0.json` to `export-v0.7.0.json` | the file each release's Export button gave |
| `storage-v0.4.0.json` to `storage-v0.7.0.json` | every `localStorage` entry each release held after Export, as an object of key → string |
| `questions-v0.4.0.json.gz`, `questions-v0.7.0.json.gz` | the released `questions.json`, gzipped. v0.5.0 and v0.6.0 are byte-identical to v0.7.0 (same sha256 in `SOURCES.txt`) |
| `anki-v0.4.0.txt.gz`, `anki-v0.7.0.txt.gz` | the file each release's Download for Anki button gave, gzipped |
| `set-v0.6.0.json` | `query`: the search typed into v0.6.0; `link`: the link its Share button made; `ids`: the rows v0.6.0 listed, in order, when it opened that link |

Tests read the gzipped files with `node:zlib` (`gunzipSync`) or Python's `gzip`.

## Reviewed retitles and retired ids

| Id | Title in v0.4.0 | Title since v0.5.0 | Why |
|---|---|---|---|
| q0176 | `Explain generics. I have never used them.` | `Explain generics in TypeScript.` | first-person wording removed (2026-11-28) |
| q0263 | `What is Supertest? You have not used it: how would you approach it?` | `What is Supertest, and how would you approach it?` | first-person wording removed (2026-11-28) |

Retired ids: none. A retired id is never used again.

A later retitle adds a row here with its reason, and the new title to `tests/retitled.json`, which every title check reads, in the same commit. A question removed with the user's yes adds its id to the retired list.

## Failure modes

Each FM names the test file it goes in. Extend an existing test of the same promise where there is one, rather than adding a twin.

### FM110 Question ids (`tests/tools/test_questions_json.py`)

1. Every id in each released `questions.json` exists in today's `dist/questions.json` with the same title, or with the new title of the retitle table.
2. No retired id exists today. (With the empty list the check runs and passes.)
3. Ids today are unique and each matches `q` plus four digits.
4. A question added today (an id in no release) passes.

Breaks it must catch: two ids swapped; ids renumbered from 1 after a question is removed; a retitle not in the table.

### FM111 `#qNNNN` opens that question (`tests/address.spec.ts`)

On a fresh load of `dist/index.html#qNNNN`, Learn shows the question with that id: its heading is the released title (or the table's new title). Check, from `questions-v0.7.0.json.gz`: q0001, q1057, q0176, and the first id of every topic file (the `file` field).

Breaks it must catch: the address opening the question next to the named one; the address pattern no longer matching `q` plus four digits. Today ids run in page order (q0001 to q1057, file by file), so a lookup by position gives the same question; it shows only once a question is added out of order.

### FM112 Released export files import (`tests/phase2.spec.ts`)

For each of `export-v0.4.0.json` to `export-v0.7.0.json`, on a page with empty storage and the clock at 2026-11-30 10:00:

1. Import through `#import-input`, then `#import-yes`. `#import-msg` reads `Progress imported: 2 known marks.` and has `data-kind="ok"`.
2. Every key of the fixture table that the file holds keeps its meaning (the last column). The backup line reads `Last backup: today`, since import sets the backup to the file's export day.
3. The same file with one more top-level field in the file (`"note": "x"`) and one more key in `progress` (`"later": {"a": 1}`) also imports, and `later` is still in `localStorage['qa-bank']` after the import.

Today's export keeps `app` `qa-interview-bank`, `format` 1 and `progress.v` 2; the existing export test checks it, extend it if it does not check all three.

Breaks it must catch: `format` accepted only above 1; a key renamed in the saved progress (for example `shaky`); a released key's value read with another meaning.

### FM113 Saved keys keep their meaning, unknown keys survive (`tests/phase2.spec.ts`)

For each of `storage-v0.4.0.json` to `storage-v0.7.0.json`, seeded with `seedAndReload()` and the clock at 2026-11-30 10:00:

1. Every key of the fixture table that the file holds keeps its meaning, the theme included. The backup line reads `Last backup: today`.
2. With one more top-level key added to the stored progress (`"later": {"a": 1}`), after one page change that saves (for example one rating), `later` is still in `localStorage['qa-bank']` unchanged, and `v` is still 2.

The promise covers top-level keys. `plan` and `mix` are rebuilt field by field, so an unknown field inside them is not kept (written in `docs/stability.md`).

Breaks it must catch: a key renamed (the old value then sits there as an unknown key and is not shown); the theme key renamed; unknown top-level keys dropped on save.

### FM114 `questions.json` keeps its fields and types (`tests/tools/test_questions_json.py`)

1. Every top-level key of each released file exists today with the same JSON type.
2. Every field of the released questions exists on every question today, with the same JSON type.
3. A field or top-level key added today passes. The existing test that asks for exactly seven fields becomes "at least the released fields", since session E adds one.

Breaks it must catch: a field removed or renamed (`tier` to `level`); a field's type changed (`section` to a number or list).

### FM115 A `#set=` link made by v0.6.0 opens the same list (`tests/share.spec.ts`)

Open today's page at the hash part of `set-v0.6.0.json`'s `link` (everything from `#`), fresh. `#shared` lists exactly `ids`, in that order.

Break it must catch: a change to how the link names ids or runs, or to the list order.

### FM116 `#locators` opens the drill (`tests/drill.spec.ts`)

The existing test "FM1 old link #locators" covers it. No new test; its break is recorded.

Break it must catch: the `#locators` address no longer opening the drill.

### FM117 Anki note ids (`tests/anki.spec.ts`)

For each of `anki-v0.4.0.txt.gz` and `anki-v0.7.0.txt.gz`, parsed with the same rules the Anki tests already use. The released files hold a row for the own card u001, so today's page is first seeded with the same release's `storage-<version>.json`:

1. Today's Anki file has a row with the same GUID for every row of the released file.
2. That row is the same question: the question title in its Front equals the title in the released Front, or the table's new title.
3. Rows that today's file adds (a question added since) pass.

Break it must catch: the GUID built from anything other than the question id (for example the position in the bank), or another prefix.

## Seen failing

Each FM is run against a page or tool with its one-line break, and must fail there. The break and the result go in the commit message.
