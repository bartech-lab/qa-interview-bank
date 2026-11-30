# What we keep stable

From v1.0.0 on, the promises below hold until the next major version. Each one means: existing names and meanings stay; additions are allowed. A new question, question field, saved key or task kind is fine. Removing, renaming or changing the meaning of an existing one needs a major version.

The tests read fixture files saved from the released v0.4.0 to v0.7.0 pages (`tests/fixtures/stable/`, made by `tools/stability_fixtures.mjs`; `SOURCES.txt` names each release's file hashes). They never compare today's code with itself. The contract for the tests is [phase10-spec.md](phase10-spec.md).

| Promise | Guarded by | Test |
|---|---|---|
| Question ids are never renumbered or reused: an id names the same question in every version | `tools/build.py` (`questions.json`), `topics/*.md` | `tests/tools/test_questions_json.py`, the `test_fm110_*` tests (FM110) |
| `#qNNNN` opens that question in Learn | `src/js/start.js` (`openFromAddress`) | `tests/address.spec.ts`, "FM111: a fresh load at #qNNNN shows that question in Learn" |
| An export file (`app` `qa-interview-bank`, `format` 1, `progress.v` 2) from every release since v0.4.0 imports, with every value keeping its meaning | `src/js/backup.js`, `src/js/data.js` (`cleanProgress`) | `tests/phase2.spec.ts`, "FM112: the export file of vX imports…" and "…with one more top-level field and one more progress key…"; "export: file name and JSON shape…" for today's file |
| The saved `localStorage` keys (`qa-bank` and its keys, `qa-bank-theme`) keep their meaning, and unknown top-level keys survive a save | `src/js/data.js` | `tests/phase2.spec.ts`, "FM113: the saved keys of vX keep their meaning…" and "FM113: with one more top-level key…" |
| `questions.json` keeps its top-level keys and question fields, with the same JSON types | `tools/build.py` (`questions_json`) | `tests/tools/test_questions_json.py`, the `test_fm114_*` tests (FM114) |
| A `#set=` link made by v0.6.0 opens the same list | `src/js/share.js` (`readSet`), `src/js/start.js` | `tests/share.spec.ts`, "FM115: the #set= link made by v0.6.0 opens #shared with exactly the rows v0.6.0 listed" |
| `#locators` opens the locator drill | `src/js/start.js` (`openFromAddress`) | `tests/drill.spec.ts`, "FM1 old link #locators (…) opens the drill" (FM116) |
| An Anki note keeps its GUID (`qib-` plus the question id), so a re-import updates the same note | `src/js/backup.js` (`ankiRow`) | `tests/anki.spec.ts`, "FM117: every GUID of the Anki file of vX is in today's file…" |

## Limits

- Unknown keys survive at the top level of the saved progress. `plan` and `mix` are rebuilt field by field, so an unknown field inside them is not kept.
- A question title may be corrected without a new id; each such change goes into `tests/retitled.json`, with its reason in the retitle table of [phase10-spec.md](phase10-spec.md) (q0176 and q0263 so far, both in v0.5.0).
- A question removed with the maintainer's yes retires its id for good; retired ids are listed in the same spec.
- An export file from a newer format than the page knows is refused with a message, never read in part.
