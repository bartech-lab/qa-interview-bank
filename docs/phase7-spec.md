# Phase 7 spec, second wave: ideas 21 to 24

The contract for the tests and code of this session. Tests are written from this file, not from the code. Ideas:
- 21: confidence before reveal; confident misses come back first;
- 22: leech alert for a question you keep not knowing;
- 23: backlog after a break, spread weakest first;
- 24: study plans of 1 week, 1 month and 3 months with visible progress;
- 72: Anki export (added 2026-11-28, user's yes).

User decisions (2026-11-28): confidence is optional and one click; the backlog is spread only when the learner presses a button; plans cover tiers and show a pace, and the daily goal stays 5, 10 or 20; due reviews stay oldest first, and only confident misses jump the queue.

Rules from earlier specs still apply (`docs/phase2-spec.md`, `docs/phase6-spec.md`):
- the page works by file://;
- no browser dialogs;
- every change to saved progress goes through `update()`, which re-reads storage first, so a stale second tab never loses another tab's data;
- question ids never change;
- days are local calendar days `YYYY-MM-DD`; "today" is the browser clock's local date.

## Words used here

- **Due order**: confident misses first, then the oldest `srs.due` first, then bank order (the order of questions in the page, bank questions before cards). Used by the daily mix, Keep going and the Review list. It replaces "oldest due first" in `docs/phase2-spec.md`; with no confident miss the two are the same.
- **Weakest first**: confident misses first, then the lowest `srs.box` first, then the oldest `srs.due` first, then bank order. Used only by Spread them (idea 23).
- **Seen**: the question has a mark (`known`, `shaky` or `missed`) or an `srs` entry.
- **Quiz round**: a quiz started from the setup page in Quiz mode, the daily mix, Keep going, Review's "Quiz these N" or a summary's Repeat button. A mock interview is not a quiz round.

## Saved progress: new keys in `localStorage['qa-bank']`

`v` stays 2. Pages from before this version keep keys they do not know, so they keep these too.

```
sure:  { qNNNN: 1 }                                   // confident misses
fails: { qNNNN: n }                                   // n: integer, 1 to 1000000
plan:  { len: 7 | 30 | 90, start: "YYYY-MM-DD", base: n } | null   // base: integer, 0 or more
```

- A missing key loads as empty (`{}`, or `null` for `plan`).
- Bad parts follow phase 2 failure mode 4 on load: each bad part is dropped, the good parts load, no page error. On import they follow failure mode 12: any bad part rejects the whole file with the damaged-file message and storage unchanged.
  - `sure`: an entry other than `1` is bad.
  - `fails`: an entry that is not an integer from 1 to 1000000 is bad (`0`, `-1`, `2.5`, `"3"`).
  - `plan`: not `null` and not an object with `len` 7, 30 or 90, a valid day `start`, and an integer `base` of 0 or more, is bad as a whole.
- A `sure` entry whose question is not in `missed` is dropped silently on load and import. It is not a bad part, so it does not reject an import.
- Reset clears all three. Export carries them; import replaces them like every other key.

## 21 Confidence before reveal

- In a quiz round, before the answer shows, the question card holds a group with `role="group"` and accessible name `How sure are you?`. Inside it are three buttons named exactly `Sure`, `Unsure` and `Guess`. The usual `Show answer` button stays beside them.
- Pressing one of the three records it as the pick for this question and shows the answer. After reveal, `#conf-said` reads `You said: Sure` (or `Unsure`, `Guess`). With no pick, `#conf-said` is absent.
- Space and `Show answer` still show the answer without a pick. There are no new keyboard keys.
- A mock interview shows no confidence group.
- The pick lives only until this question is rated or the round ends. Nothing about it is saved unless the rating below saves it. Pressing End after a pick saves nothing.
- Rating:
  - Didn't know with the pick `Sure` sets `sure[id] = 1`.
  - Didn't know with any other pick or none deletes `sure[id]`.
  - Shaky or Knew it deletes `sure[id]`, whatever the pick.
  - Unmarking a question in Learn (pressing a pressed mark) deletes `sure[id]`.
- Confident misses come back first: due questions in `sure` lead the due order. A confident miss rated today is not due today (box 0 is due tomorrow); it leads tomorrow.
- Round summary: the to-review list shows confident misses first, then Shaky, then the other Didn't know. A confident miss's row carries the tags `Didn't know` and `Was sure`.
- Review: a filter button named `Was sure` lists the questions in `sure`. Each such row carries a `Was sure` tag.

## 22 Leech alert

- Didn't know adds 1 to `fails[id]` (from 0 when absent). Knew it deletes `fails[id]`, from a quiz, a mock interview or Learn's `Mark as known`. Shaky leaves it. Unmarking in Learn deletes it.
- Mock interviews count and clear `fails` and `sure` like any rating, but never show the banner.
- With `fails[id]` 3 or more, a banner with class `leech` and `role="note"` shows:
  - in a quiz round, after the answer shows, above the answer, inside `#quiz`;
  - in Learn, above the answer, inside `#reader`.
- Banner text: `You didn't know this N times. Read the whole answer slowly, follow-ups included, and write a note in your own words.` N is `fails[id]`.
- In the quiz, the banner holds a `textarea.note` with accessible name `My note`, filled with the saved note. Typing saves it like Learn's note box. Learn's banner has no box; Learn's own `My note` box stays where it is.
- With `fails[id]` 2 or less, or absent, no banner shows.
- Review: a filter button named `Keeps slipping` lists the questions with `fails` 3 or more. Each such row carries a `Keeps slipping` tag.
- Review filter order: `All`, `Due`, `Shaky`, `Didn't know`, `With note`, `Was sure`, `Keeps slipping`. `All` also lists rows that only these two filters match.
- Deleting an own card deletes its `sure` and `fails` entries.

## 23 Backlog after a break

Words: G is the daily goal (`mixSize`). The **backlog** is the due questions (bank and cards) not in today's `mix.ids`. N is its size.

- The offer `#backlog` shows inside `#today`, after the daily-goal controls, so `#mix-start` stays the first button in `#home`. It shows when N is more than G and the interview date is not today or tomorrow. A past interview date counts as no date.
- Offer text: `N more reviews are due beyond today's mix. Spread them over the next D days, weakest first?` with the button `#spread-btn` named `Spread them`. The word is `day` when D is 1.
- Days and pace: by default P = G and D = ceil(N / G). With an interview date E 2 or more days away, the free days are tomorrow to E minus 1 (days left minus 1). When D is more than the free days, D becomes the free days and P = ceil(N / D). A past E counts as no date.
- Pressing `Spread them` runs inside `update()`, on progress as it is in storage then:
  - It recomputes the backlog. Today's mix is kept as it is.
  - The i-th backlog question in weakest-first order (counting from 0) gets `due` = tomorrow + floor(i / P).
  - `box`, `last` and `was` never change. Marks, `sure` and `fails` do not change.
  - A later change of interview date (or Clear) still undoes and redoes the phase 2 pull from `was`.
- After pressing, `#backlog` reads `Spread N reviews over the next D days.` with no button, until home is drawn again. The Review badge then counts only the due questions left, which are today's mix questions not yet rated.
- With N equal to G or less, no offer shows.

## 24 Study plans

Plans:

| `len` | Name | Scope | Title words |
|---|---|---|---|
| 7 | 1 week | Core bank questions | `1-week plan: Core` |
| 30 | 1 month | Core and Standard bank questions | `1-month plan: Core + Standard` |
| 90 | 3 months | every bank question | `3-month plan: everything` |

Cards are never in a plan. Counts come from the bank in the page (today 265, 897 and 1,057).

Home has a section `#plan` (`aria-label="Study plan"`) after `#today` and before the Topics section.

No plan (`plan` is null):
- Three buttons: `#plan-7` `1 week: Core, 265 questions`, `#plan-30` `1 month: Core + Standard, 897 questions`, `#plan-90` `3 months: everything, 1,057 questions`. Numbers above 999 use a comma.
- Pressing one saves `plan = { len, start: today, base }`, where base is the seen count of that plan's scope at that moment, and draws the running plan.

Running plan. L = `len`, the end day is `start` + L − 1, and D = days from `start` to today + 1, at least 1 (clock moved back). S = seen in scope, K = known in scope, N = scope size, U = N − S.
- `#plan-title`: `<title words>, day D of L`, for example `1-month plan: Core + Standard, day 4 of 30`.
- A bar `#plan-bar` with `role="img"` and aria-label `K known, S−K seen but not known, U unseen` (numbers filled in).
- `#plan-line`: `S of N seen, K known`.
- `#plan-status`: expected E = min(N, base + ceil((N − base) × D / L)).
  - S above E: `X ahead of plan`, X = S − E.
  - S equal to E: `On track`.
  - S below E: `X to go today to stay on track`, X = E − S.
- `#plan-pace`: `To finish by <end day>: P new questions a day`, P = ceil(U / (L − D + 1)). The end day is written `D Month YYYY` in English, for example `14 February 2026`. `#plan-pace` is hidden when U is 0.
- `#plan-stop`, named `Stop the plan`: sets `plan` to null; nothing else changes. No confirm.

Ended plan (today after the end day):
- `#plan-title`: `The plan ended on <end day>: S of N seen, K known.`, with the end day written as above.
- The three start buttons show again; pressing one replaces the old plan.

The daily mix and its goal are not changed by a plan.

## 72 Anki export

Home's backup row has a button `#anki-btn` named `Download for Anki`, after `Import progress`. It downloads `qa-interview-bank-anki-YYYY-MM-DD.txt` (today's date): a UTF-8 text file Anki 2.1.54 or newer imports with File, Import. Anki 2.1.54 to 25.7.2 puts the cards into `Default` unless a deck `QA Interview Bank` exists; 25.7.3 and newer create it (seen 2026-11-29, `docs/phase8-spec.md`, "Anki import check"). It works with storage blocked and does not change saved progress.

The file starts with exactly these header lines, in this order (fields separated by one tab):

```
#separator:tab
#html:true
#notetype:Basic
#deck:QA Interview Bank
#guid column:1
#tags column:4
#if matches:update current
#columns:GUID	Front	Back	Tags
```

Then one row per bank question in bank order, then one row per own card in the order they show in Learn. Each row has 4 fields separated by a tab. Every field is wrapped in double quotes, and a double quote inside a field is written twice (`""`). A field may hold newlines inside its quotes. Rows end with `\n`.

| Field | Bank question | Own card |
|---|---|---|
| GUID | `qib-` + id, e.g. `qib-q0001` | `qib-` + card id, e.g. `qib-u001` |
| Front | the question title as the page shows it (inline Markdown as HTML), then the starter code or "What you receive" part when the question has one | the card's question, HTML-escaped, newlines as `<br>` |
| Back | the answer as HTML: the text before the first labelled part, Short answer, Enough for the time limit, Common trap, Full explanation, Follow-up questions and Sources, each part that exists under a bold label | the card's answer, HTML-escaped, newlines as `<br>` |
| Tags | `qa-interview-bank`, the topic name from the file name without its number (`01-playwright` gives `playwright`), the tier in lower case, the topic slug; separated by single spaces | `qa-interview-bank my-card` |

- The same question always gets the same GUID, so importing a newer file updates the cards already in Anki instead of adding copies. `#if matches:update current` asks Anki to update them; without it Anki's own default for existing notes applies (Anki source, `rslib/src/import_export/text/csv/metadata.rs`, checked 2026-11-28).
- `#notetype:Basic` names the English stock note type. An Anki whose stock type has another name (for example in Polish) ignores the line and uses its default note type; nothing fails.
- The file holds no page controls: no raw `<button`, `<details` or `<textarea` tag, no raw tag with an `onclick` attribute (a tag here starts with a real `<`; code shown in an answer is escaped, so `&lt;button` or the word `onclick` inside code is fine), and no "Report an error" link.
- Code blocks are `<pre><code>`; their lines stay on separate lines.
- A double quote in question or answer text is written as a plain `"` (doubled by the field quoting), not `&quot;`.

### Failure modes (Anki export)

35. The header lines are exactly the eight above, and the file name carries today's date.
36. Row count = bank questions + own cards; every GUID is `qib-` + an existing id, and all GUIDs are unique.
37. Parsing the rows with the quoting rule above gives exactly 4 fields per row. A bank question whose text has a double quote round-trips: the parsed Front or Back holds the quote once.
38. An own card whose question is `Say "hi" <b>now</b>` and whose answer has two lines exports its Front as `Say &quot;hi&quot; &lt;b&gt;now&lt;/b&gt;` (or with `"` kept, but never a raw `<b>`) and its Back with `<br>` between the lines.
39. No row holds a raw `<button`, `<details` or `<textarea` tag, a raw tag with an `onclick` attribute (regex `<[a-z][^>]*\sonclick=`), or `Report an error`. Escaped code such as `&lt;button onclick=...&gt;` in q1017 or q1046 is allowed.
40. A question with a multi-line code block in its answer keeps the block's line breaks inside `<pre><code>`.
41. Tags of a Core Playwright question are `qa-interview-bank playwright core <slug>`.
42. Storage blocked: the download still works; no page error.

## Failure modes

Each line is covered by at least one test.

### Saved progress

1. Progress with none of the new keys (phase 2 or phase 6 shape) loads with marks, notes, `srs` and the mix unchanged; no banner, no offer, no plan.
2. Bad values on load are dropped part by part: `sure: { q0001: 2 }`, `fails: { q0001: 0 }`, `fails: { q0001: "3" }`, `plan: { len: 14, ... }`, `plan.start: "2026-02-30"`, `plan.base: -1`. The good parts load; no page error.
3. The same bad values in an import file reject the whole file; storage stays byte-identical.
4. `sure` for a question not in `missed` is dropped on load, and an import file with it is accepted.
5. Export, then import into an empty page: `sure`, `fails` and `plan` come back equal.
6. Reset clears `sure`, `fails` and `plan`.

### Two tabs

7. Tab A rates q0001 Didn't know with Sure; stale tab B then rates q0002 Knew it. Storage holds `sure.q0001`, `fails.q0001` and q0002's mark.
8. Tab A starts a plan; stale tab B rates a question. The plan stays.
9. Tab A rates two backlog questions; stale tab B presses Spread them. The spread uses storage as tab A left it: the two rated questions keep their new `due`.

### Confidence

10. Sure, then Didn't know: `sure[id]` is 1.
11. Sure, then Knew it: no `sure[id]`. Sure, then Shaky: no `sure[id]`.
12. Unsure or Guess, then Didn't know: no `sure[id]`.
13. Space with no pick, then Didn't know: no `sure[id]`, and `#conf-said` was absent.
14. Sure, then End before rating: storage unchanged.
15. A confident miss due today is first in a new day's mix and first in Review's Due list, ahead of an older-due question that is not a confident miss.
16. Due order without confident misses stays oldest due first, even when the older one is in a higher box.
17. A mock interview shows no `How sure are you?` group.

### Leech

18. `fails` 2: no `.leech` in the quiz or Learn. `fails` 3: the banner shows in both with `3 times`.
19. Didn't know from 2 makes 3. Knew it deletes `fails`. Shaky keeps it.
20. A note typed in the quiz banner's box is saved to `notes[id]` and shows in Learn's note box.
21. A mock interview on a question with `fails` 3 shows no banner. Didn't know there still adds 1.
22. Deleting an own card with `sure` and `fails` removes both entries.

### Backlog

23. N equal to G: no `#backlog`. N = G + 1: the offer shows with that N.
24. Spread with no date: weakest first gets the nearer days, P = G per day; box, last and was unchanged; today's mix ids unchanged.
25. Interview in 3 days, too few days: D = 2, P = ceil(N / 2); no `due` after the day before the interview.
26. Interview tomorrow or today: no offer. Interview 5 days ago: offer as with no date.
27. A pulled entry (with `was`) is spread; clearing the interview date afterwards sets its `due` back to `was`.

### Plans

28. Starting each plan saves `len`, `start` = today and the right `base`; the title, line, bar label and status follow the rules above, checked against counts computed from the seeded progress.
29. Clock moved back before `start`: D is 1; no crash.
30. Today after the end day: the ended text and the three start buttons.
31. Every question in scope seen: `#plan-pace` hidden.
32. Behind, on track and ahead each give their `#plan-status` text.

### Screen and contrast

33. On a 390 px screen (tag `@narrow`): the Review filters, the confidence group, the quiz `.leech` banner, `#backlog` and `#plan` cause no sideways scroll.
34. `#plan-line`, `#plan-status` and the `#backlog` text reach 4.5:1 against the background behind them, in Light and in Dark, whether chosen or taken from the system.

## Page parts the tests use

| Part | Selector or name |
|---|---|
| Confidence group | `#quiz` role `group` named `How sure are you?`; buttons `Sure`, `Unsure`, `Guess` |
| Confidence after reveal | `#conf-said` |
| Leech banner | `#quiz .leech`, `#reader .leech` (class, not id: Learn and the quiz can both hold one) |
| Quiz note box | `#quiz textarea.note`, name `My note` |
| Review filters | buttons `Was sure`, `Keeps slipping`; tags `.rq-row .tag` |
| Summary tags | `.summary .tag` with text `Was sure` |
| Backlog | `#backlog`, `#spread-btn` |
| Anki export | `#anki-btn` |
| Plan | `#plan`, `#plan-7`, `#plan-30`, `#plan-90`, `#plan-title`, `#plan-bar`, `#plan-line`, `#plan-status`, `#plan-pace`, `#plan-stop` |
