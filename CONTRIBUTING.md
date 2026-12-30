# Contributing to QA Interview Bank

Thank you for helping. Most changes are to the questions: plain Markdown files in `topics/`, one per topic.

The quickest help needs no setup. Open an issue with **Improve a question** (a missing trap, a better source, an out-of-date fact) or **New question**. The **Report a problem with this answer** link under every answer opens the first one with the question filled in.

## A question

The questions are plain Markdown in `topics/`, one file per topic. A question looks like this:

```markdown
### What is the difference between PUT and PATCH?

Topic: api-rest | Core | id: q0308

**Say:** The short answer, as you would say it out loud.

**Trap:** The answer that sounds right but loses the point.

**Full process:** The longer explanation, with code.

**Follow-ups:**
- *A likely next question?* Its short answer.

**Source:** https://link-to-the-docs

Verified: 2026-11-30, Playwright 1.65.1
```

Keep the `id` of an existing question when you edit it; saved progress and issue reports point to it. A new question takes the next free id.

The browser tests and the code checks need [Yarn 6](https://v6.yarnpkg.com/getting-started.html). Install it once, then open a new terminal:

- Linux and Macs with Apple silicon: `curl -sS https://repo.yarnpkg.com/install | bash`
- Windows: `powershell -c "irm https://repo.yarnpkg.com/install.ps1 | iex"`
- Macs with an Intel processor: Yarn 6 has no version for them yet. There you can still edit questions and run `build.py`, `leak_check.py` and `content_check.py` below; GitHub runs the rest on your pull request.

After a change, run the checks:

```sh
python3 tools/build.py          # the page builds
python3 tools/leak_check.py     # no answer states one person's career history
python3 tools/content_check.py  # every question has its Topic line and Say, no title repeats, Source links are http(s)
yarn install                    # once: installs Playwright and the libraries that the code examples import (needs Node.js 20 or newer)
yarn playwright install         # once: downloads Chromium, Firefox and WebKit
yarn test                       # builds the page and runs the browser tests
yarn lint                       # after a change in tests/, tools/ or src/js/ (needs Node.js 22.18 or newer): Oxlint, the types of the tests, exports that nothing uses
pipx run ruff==0.17.8 check     # after a change in a Python file
python3 tools/example_check.py  # the code examples of topics/13-live-coding.md run (after a change there)
python3 tools/types_check.py    # the code examples of topics 01 to 10 type-check (after a change there)
```

`example_check.py` lists every code block of `13-live-coding.md` in its MANIFEST, with a file path or a reason to skip it. A new block there needs an entry, or the check fails.

`types_check.py` checks every `ts` or `tsx` block in topics 01 to 10. A block without an `import` line gets the Playwright imports and fixtures (`page`, `request` and others) in front, and one with a `...` line is skipped. A library the examples import besides Playwright goes into `tools/example-types/package.json`; then run `yarn install`. The blocks of one answer share a folder: start a block with its file name (`// pages/login.page.ts`) so another block can import it, and give a file the answer imports but does not show a stand-in in EXTRA_FILES. The check accepts a missing package or file, and in such a short block a name an earlier block defines, but no other type error. Mark an error the example shows on purpose in a comment on its line: `// error TS2322: ...`. A block that is wrong on purpose (a buggy example the question asks to fix) goes into its EXPECTED list with the reason.

`yarn test` runs every test in three browsers at desktop and phone width. WebKit needs system libraries that Ubuntu and macOS have; on other Linux systems it may not start. Then run only the others: `yarn playwright test --project 'chromium-*' --project 'firefox-*'`.

`leak_check.py` prints each problem line with a label. `[personal]` means the line states one person's career history, such as "I have used X" or "in a previous job". Reword it as advice ("If you have used X, say how"). If the line is fine as it is, read it once more, then run `python3 tools/leak_check.py --accept`. That stores a fingerprint of the line in `tools/reviewed-lines.txt`; commit that file with your change.

### Required and optional parts

- **Required:** the `### ` title, the `Topic: <topic> | <tier> | id: qNNNN` line and **Say:**. `tools/content_check.py` fails without them.
- **Optional:** **Trap:**, **Full process:**, **Follow-ups:** and **Source:**. Add them when they help; the check only counts the questions without them.
- **Titles** must not repeat, ignoring case and punctuation.
- **Source** links start with `https://` (or `http://`). Link the page that shows the fact: the official docs, a changelog, a standard.
- **Verified** is the last line: the day you checked the answer against the tool, and the versions you ran or read (`Verified: 2026-11-30, Playwright 1.65.1, TypeScript 7.0.2`), or only the date when the answer's point does not depend on a tool (a test design technique stays true even if its example runs on Node). Tool names and versions come from `src/tool-versions.json`: check against the version it names. An entry moves only together with a re-review of every answer that names the tool ([docs/phase11-spec.md](docs/phase11-spec.md), section 2). The page marks an answer that names a tool as possibly out of date 12 months after that day, or when a version is behind the table; a line without a tool is never marked by date. Every question needs the line; `tools/content_check.py` fails without it. How a review checks an answer: [docs/phase11-spec.md](docs/phase11-spec.md), section 7.
- **Topic** is a slug from [docs/tiers.md](docs/tiers.md). A new topic also needs keyword patterns in `src/topic-keywords.json`, so the job-ad paste can find it; the build fails without them.

### Key points (optional)

A question may list the main ideas a good answer contains. In the Mock interview, after the learner types an answer, the page marks each point "found in your answer" or "not found" by matching words. Put the block right before the Verified line:

```
**Key points:**
- Retries the check until it passes or the timeout ends {retr | until | re-read}
- The default expect timeout is 5 seconds {5 second | five second | expect timeout}

Verified: 2026-11-30, Playwright 1.65.1
```

- One line per point: `- `, the text the learner sees, then its terms in `{ }`, separated by ` | `. No `{` or `}` inside the text.
- A point is found when one of its terms starts a word of the typed answer, ignoring case and punctuation. `retr` matches "retries"; `wait` does not match "await"; a term of several words must match word for word (`auto wait` matches "auto-waiting"), or written together (`set up` matches "setup"). A one-word term is not split (`setup` does not match "set up"), so write the spaced form.
- `tools/content_check.py` fails when:
  - the block is malformed or not right before the Verified line;
  - there are fewer than 2 or more than 6 points;
  - a term has fewer than 3 letters or digits;
  - no term of a point is found in the question's own answer;
  - any term of a point is found in the question's title. Title words are no evidence: the learner has just read them;
  - two points share a term, or a term of one point is found in a term of another (`timeout` beside `timeout error`).
- Good terms are the words a learner who knows the idea would say: the API name and a plain word for it. Add both forms where they differ (`5 second | five second`, `behaviour | behavior`). Avoid words any answer contains (`default`, `use`, `list`) and prefixes that hit other words (`log` matches "login", `repo` matches "report").
- The full rules are in [docs/phase18-spec.md](docs/phase18-spec.md).

### Write for anyone

The answers are a script any candidate can read aloud. Never state one person's career ("I used X at my last job"). Write advice instead: "If you have used X, say where and what it caught." `tools/leak_check.py` flags such lines; the pre-commit hook runs it (`ln -s ../../tools/pre-commit .git/hooks/pre-commit`).

## Code changes

The page is one file built from `src/` by `tools/build.py`. Each feature has a spec in `docs/` (`phase2-spec.md` to `phase6-spec.md`); the browser tests are written from it. Change the spec first, then the tests, then the code.

- `python3 -m unittest discover -s tests/tools -t .` tests the tools.
- `yarn test` builds the page and runs the browser tests.
- The page must keep working when opened by double-click (file://), with nothing loaded from the network.

## What we keep stable

Some names and meanings stay the same from version to version: question ids and their `#qNNNN` addresses, the export file, the saved progress keys, the fields of `questions.json`, `#set=` share links, the `#locators` address and the Anki note ids. [docs/stability.md](docs/stability.md) lists each promise with the test that guards it. Adding a question, a field or a key is fine. Removing, renaming or changing the meaning of an existing one needs a major version. A new title for an existing question goes into `tests/retitled.json`, with its reason in the retitle table of `docs/phase10-spec.md`.

## Releases

A maintainer pushes a tag `vX.Y.Z`. The Release workflow builds the page and attaches `qa-interview-bank.zip` and `questions.json`. The release text lists the questions added, removed and changed since the previous tag (`tools/release_notes.py`). Saved progress is keyed by question id, so keep ids stable.

## Licence

By contributing you agree that code is under MIT and questions and answers under CC BY-SA 4.0, as in [LICENSE](LICENSE) and [LICENSE-CONTENT.md](LICENSE-CONTENT.md).
