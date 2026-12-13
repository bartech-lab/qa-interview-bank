# Phase 18 spec: grading without AI (session J1, ideas 78 and 103)

The contract for session J1, built on the branch `j1-grading`. Tests are written from this file and the older specs, not from the code. Rules from `docs/phase2-spec.md` to `docs/phase20-spec.md` still apply. No class or id that an existing test selects is renamed.

## What it does

- **Idea 78, key points.** A question can carry a short list of key points. In the Mock interview, after the learner typed an answer and pressed Show answer, the page lists the question's key points and marks each as **found in your answer** or **not found**. It matches words; it does not judge whether the answer is right, and the page says so.
- **Idea 103, a structure checklist for "How would you test X" questions.** The same mechanism, with one fixed list of five angles for every question whose title starts with "How would you test". The five angles are the five testing frameworks James Whittaker saw in Google interviews ("Interviewing Insights and Test Frameworks", Google Testing Blog, 2010-01-05, https://testing.googleblog.com/2010/01/interviewing-insights-and-test.html). The post describes them and does not rank them, so the page shows which angles the answer touched, not a score.
- **Content in this phase:** key points for the Core questions of `01-playwright` (70 of 76 after the follow-up of 2026-12-01; see the review log). Other topic files: 66 of their 158 Core questions so far (review log, "Other topic files"). 13-live-coding is left out: its Core questions are coding tasks, 14 of 36 answers hold more code than prose, and word matching fits spoken answers. 09-mobile and 12 have no Core questions.

Not in this phase: a saved grade, a key-point view outside the Mock interview, key points in the Anki file.

## Words used here

- **Answer text**: the question's Markdown below its `Topic:` line, without the key-points block and the Verified line.
- **Normalised text**: the text in lower case, with every character that is not a letter or a digit replaced by a space, and runs of spaces collapsed to one. `Web-first` and `` `web first` `` both become `web first`; `re-reads` becomes `re reads`.
- **A term is found in a text** when the normalised term starts a word of the normalised text and the following words match in order. A term is a word prefix: `retr` is found in "it retries"; `wait` is not found in "await" (it does not start a word there). A term of several words must match word for word, with the last word as a prefix: `auto wait` is found in "auto-waiting". A term of several words is also found when its words written together start a word of the text: `set up` is found in "setup", `base url` in "baseURL", but not in "reset" (added 2026-12-01: learners write compounds both ways; across all 1,060 answers the new matches were almost all the same word written together, such as setup, backend, baseURL, teardown). A one-word term is not split: `setup` is not found in "set up", so write the spaced form.
- **A key point is found** when at least one of its terms is found.
- In code: `build.words(text)` gives the normalised words, `build.term_found(term, text)` says whether a term is found (`tools/build.py`); the page has the same rule in `src/js/mock.js`. FM131's rows test the matcher itself, so a row may use a term the content check would refuse (`5 s` is under 3 characters).

## The key-points block

In a topic file, the block goes right before the Verified line, which stays the question's last line:

```
**Key points:**
- Retries the check until it passes or the timeout ends {retr | until | re-read}
- The default expect timeout is 5 seconds {5 second | expect timeout}

Verified: 2026-11-30, Playwright 1.65.1
```

- One line per key point: `- `, the text shown to the learner, a space, then `{` terms separated by ` | ` `}` at the end of the line.
- 2 to 6 key points per question. Each term has at least 3 letters or digits after normalising.
- The text shown may contain backticks (shown as code) but no `{` or `}`.

Content check rules (`tools/content_check.py`), each a failure:

1. A block that does not match the format above, or is not right before the Verified line (or the question's end, if it has none).
2. Fewer than 2 or more than 6 key points; a term shorter than 3 characters.
3. A key point that is not found in its own question's answer text (the model answer must cover its own points).
4. A key point that is found in the question's title (a term like `playwright` would mark every answer).
5. Two key points that share a term, or a term of one point found in a term of another (`timeout` beside `timeout error`): one typed word would mark both points.

## Data

- The build strips the block, as it strips the Verified line. `md` (the `body` in `questions.json`), `q` and `verified` stay byte-identical to a build without the block.
- `questions.json` gets one added field per question, `keyPoints`: a list of `{ "text": string, "terms": [string] }`, empty when the question has none. Existing fields keep their names, types and meaning (`docs/stability.md`).
- The data version's hash covers the key points, so the page and its offline copy refresh when they change.
- Not counted as a change: the release notes' Changed list compares `q` and `md` only, so a question that only gains key points is not listed as changed.
- The Anki file is unchanged: the same note ids, fields and text for every question.
- Nothing new is saved in the browser. Typed Mock answers stay in memory only, as before.

## In the Mock interview

After Show answer, under "Your answer" (when shown) and before the model answer:

- A question with key points shows a box `#mock-keys` headed **Key points**. Each point is a list item.
  - Something typed: each item carries the mark "found in your answer" (class `found`) or "not found" (class `missing`), as text, not colour alone. The heading reads `Key points: N of M found in your answer`.
  - Nothing typed (empty or only spaces): the list shows without marks and without a count; the heading stays `Key points`.
  - Under the list, one muted line: `Matched by words, not judged: a found point can still be wrong, and a point said in other words shows as not found.`
- A question whose title starts with "How would you test" (case-insensitive) shows a box `#mock-angles` headed **Five angles testers take**, with the five angles below, marked the same way (`N of 5 touched` when something was typed). Its last line links the post. A question can show both boxes.
- The boxes do not change the rating buttons, the timer, the times table or Copy my answers.

The five angles (text shown, then terms):

| Framework | Text shown | Terms |
|---|---|---|
| Input Domain | Inputs: which values matter, and how they relate | `input`, `values`, `parameter`, `field`, `test data`, `data set` |
| Divide and Conquer | Features: split it into parts and order them | `feature`, `parts`, `component`, `module`, `split`, `break it down`, `priorit` |
| Fishbowl | Watching: use it and observe the visible results | `observe`, `watch`, `output`, `results`, `logs`, `log file`, `monitor`, `measure`, `metric` |
| Storybook | Stories: real users doing real work, main path first | `scenario`, `journey`, `story`, `stories`, `use case`, `who use`, `real user`, `personas`, `user persona`, `happy path`, `main path` |
| Pessimist | Edge cases: bad input, bad data, broken setups | `edge case`, `negative`, `invalid`, `boundar`, `error`, `misconfig`, `broken`, `bad input`, `bad data`, `wrong input` |

The terms are checked against the bank's own "How would you test" answers (section "Checklist check" below). No term is a word that most answers hold anyway (`user`, `data`, `log`, `part`, `value`; `edge` alone, which is also the browser; `persona`, which starts "personal"): those also start "login", "particular" and "valuable", so a weak answer would touch angles by accident (FM135, weak-answer row).

## Failure modes

| FM | Case | Expected |
|---|---|---|
| FM131 | Matching table: `retr` in "it retries"; `wait` in "await"; `auto wait` in "auto-waiting"; `web first` in "`web-first`"; `5 s` in "5 seconds"; `5 s` in "15 s"; `toBeVisible` in "tobevisible()"; `Ü` terms (`überprüf` in "Überprüfung") | found, not found, found, found, found, not found, found, found |
| FM131 joined | `set up` in "the setup step", `base url` in "baseURL", `auto wait` in "autowaiting"; not `set up` in "a reset upload" or "it sets up"; not `setup` in "set up"; on the page, the same three terms against one typed answer | found, found, found; not found ×3; page: 2 of 3 |
| FM132 | Mock, a question given 3 key points, typed text matching 2 | `Key points: 2 of 3 found in your answer`; 2 items `found`, 1 `missing`, each with its words |
| FM132 gap | Key points typed, key points with nothing typed, and both boxes on a "How would you test" question | each box ends at least 8 px above the block under it, so it does not read as one block with the short answer (added 2026-12-01 after the live screenshot) |
| FM133 | Mock, the same question, nothing typed (and only spaces) | `Key points` heading, 3 items, no marks, no count |
| FM134 | Mock, a question with no key points | no `#mock-keys` |
| FM135 | Mock, a "How would you test" question, typed text touching inputs and edge cases | `#mock-angles` shows `2 of 5 touched`, the two items marked; the link opens the 2010 post |
| FM135b | Mock, a "How would you test a login page" question, typed "I would log in as a user with my personal data, in particular a valuable account, on Edge and Chrome, and see that the login works." | `0 of 5 touched` |
| FM136 | Mock, a question whose title does not start with "How would you test" (for example "Why would you test X") | no `#mock-angles` |
| FM137 | Build: a topic file with a key-points block | `md`, `q` and `verified` equal the same file without the block; `keyPoints` holds the points in order |
| FM138 | Content check: each of rules 1 to 5 broken once (block after the Verified line, 1 point, a 2-letter term, a point not in the answer, a point found in the title, a term shared by two points, a term found in another point's term) | one failure each, naming the question id |
| FM139 | Typed text with HTML (`<img src=x onerror=alert(1)>`) | shown as text, no element made, no dialog |

Breaks each test must fail on (one line each):

1. Raw substring matching instead of word start (FM131 `wait`/`await`, FM132 if its text is built for it).
2. The mark from the typed text inverted, or counted from the model answer (FM132).
3. Marks shown when nothing is typed (FM133).
4. The block left in `md` (FM137).
5. Content rule 3 or 4 removed (FM138).
6. The title test for the checklist dropped, so every question shows it (FM136).

## Checklist check

Run once in this session over the "How would you test" questions' own answers (09 q-id of "a Flutter app", 10 "tenant isolation", 04 "data stored in a document database", 08 "a chatbot" and "guardrails", 05 "a login page", "an elevator", "a pencil", "a checkout flow", "a search box"), recording which angles each answer touches. The result is in the review log below; a model answer that misses an angle is not changed (J1 changes no answer text).

## Review log

Checklist check, 2026-12-01 (archpc, the angles' terms run over each answer's Say and over its whole answer text). Angles touched, of 5, first with the first terms, then with the final, tighter terms (after a review found `log`, `part`, `value`, `user` and `data` touching angles by accident, e.g. in "login"):

| Question | Say, first terms | Say, final | Whole answer, final | Say misses, final |
|---|---|---|---|---|
| q0491 data in a document database | 1 | 1 | 1 | Features, Watching, Stories, Edge cases |
| q0532 a login page | 5 | 4 | 4 | Features |
| q0533 an elevator | 3 | 0 | 1 | all five |
| q0534 a pencil | 1 | 1 | 3 | Inputs, Features, Watching, Edge cases |
| q0535 a checkout flow | 4 | 3 | 3 | Features, Watching |
| q0536 a search box | 4 | 2 | 2 | Features, Stories, Edge cases |
| q0814 a chatbot | 3 | 2 | 3 | Features, Watching, Edge cases |
| q0826 guardrails on an LLM feature | 5 | 4 | 4 | Stories |
| q0874 a Flutter app | 0 | 0 | 1 | all five |
| q0936 tenant isolation | 2 | 1 | 3 | Inputs, Features, Watching, Stories |

The final terms trade recall for precision: a weak answer of everyday words touches nothing (FM135b), and the bank's own answers, which group tests by quality area (function, safety, usability) rather than by Whittaker's frameworks, touch fewer angles. The box is a prompt to think from another angle, not a grade.

Found on the way: `who use` added to Stories after q0534's "who uses it (a child, an artist, an office)" showed as not touched. q0874 and q0491 are tool questions (test levels, document shape), where the five angles fit loosely; they keep the box, since the title rule is the spec's and J1 changes no answer. No answer text was changed.

Key points for 01-playwright, 2026-12-01 (archpc). Drafted from each question's answer text only by `tools-local/j1-keypoints.py` through the delegation wrapper (Claude Haiku 5.5 on API credits answered every call); each draft checked by the content rules, with terms found in the title, under 3 characters or missing from the answer dropped, then retried up to 3 times. Second check by a fresh `sonnet` reviewer per batch, AGREE or DISAGREE per question with one reason:

- Round 1, 76 questions: 42 agreed, 34 disagreed (mostly generic terms: `first`, `use`, `java` also starting "JavaScript", `log` starting "login", one term shared by two points).
- Round 2, the 34 redrafted with the reviewer's reason and stricter drafting rules: 18 agreed, 16 disagreed.
- Applied: the 60 agreed. Not applied (no key-points block): q0018, q0020, q0021, q0045, q0049, q0060, q0063, q0092, q0120, q0127, q0137, q0138, q0139, q0145, q0152, q0161; the reasons are in the night digest.
- Round 3, 2026-12-01 (maintainer's go): the 16 redrafted with the round 2 reasons (Claude Haiku 5.5 on API credits), then a fresh `sonnet` reviewer: 2 agreed, 14 got a one-term fix each, applied and judged again (9 agreed); the reviewer's last term fixes for the other 6 were applied after the content check, without a third round. q0137 has no key points: its title says "masking", so the content rules forbid the term `mask`, and the reviewer accepted leaving it out. Applied: 15, so 75 of the 76 Core questions have key points. Main and the branch built side by side differ only in `keyPoints` (15 questions).

Proof that J1 changes no answer: main (d30ed3c) and the branch built side by side give the same `id`, `title`, `topic`, `tier`, `file`, `section`, `body` and `verified` for all 1,060 questions; the only added field is `keyPoints` (60 non-empty); the Download for Anki files are byte-identical (13,812 lines); `git diff` on `topics/` holds additions only, in 01 only.

Follow-up, 2026-12-01 (maintainer's go on four ideas):

- Word forms: `5 seconds` did not match "five seconds" (checked with `build.term_found`). q0001 and q0005 got `five second` and `thirty second` beside the digits; no reviewer judged that addition.
- Playwright lists with a point of one term or only phrases (25), plus the 6 that shipped without a final AGREE: rewritten by a `sonnet` reviser, then judged by a fresh `sonnet` judge. 10 rewrites agreed and replaced the live list (q0039, q0046, q0060, q0063, q0072, q0073, q0127, q0146, q0149, q0152). Where the rewrite was rejected but an earlier reviewer had agreed with the live list, the live list stays. q0021, q0045, q0049, q0120 and q0145 never had an AGREE; one more judge pass on their live lists disagreed, so their blocks were removed and wait. Playwright: 70 of 76.
- Rule for this run: a list goes in only when a judge agreed with its final text; two rounds at most; no hand fixes after the last judgement.

Other topic files (02, 03, 04, 05, 06, 07, 08, 10, 11), 2026-12-01: 158 Core questions drafted by Claude Haiku 5.5 on API credits through the delegation wrapper with the updated prompt (all passed the content rules at the first try).

- Round 1, 8 fresh `sonnet` reviewers: 10 agreed, 148 disagreed. Most frequent reasons: a generic term (88 mentions), a missed word form (47), a prefix trap (29).
- Round 2: the 148 rewritten by `sonnet` revisers from each reason (all passed the content rules and a check that no term of one point is found inside a term of another), judged by 8 fresh `sonnet` judges: 56 agreed, 92 disagreed. Only 1 disagreement was about joined against split words (`devtools`), so the matcher stays word-start only.
- Applied: 66 (02: 6, 03: 7, 04: 3, 05: 18, 06: 9, 07: 4, 08: 3, 10: 4, 11: 12). The other 92 wait; the judges' reasons are in the follow-up's working files, not kept in the repository.
- Proof: origin/main and the working tree built side by side give equal fields for all 1,060 questions except `keyPoints` (83 changed: 66 added, 10 rewritten, 5 removed, 2 with word forms).

Second follow-up, 2026-12-01 (maintainer's go on four more ideas):

- Matcher: a term of several words is also found written together at a word start (`set up` in "setup"); see "Words used here" and FM131 joined. The title rule got stricter with it: q0236 lost `micro task` and `macro task`.
- The 98 waiting Core lists, written again by `sonnet` from the last judge's reason and judged by fresh `sonnet` judges: 40 agreed and applied, 2 got no verdict, 56 disagreed; all 58 wait.
- Standard tier, 01-playwright: 96 lists written by `sonnet` (no cheap first draft: it had 10 of 158 agreed), all passed the content rules, fresh judges agreed with 38, applied; 58 wait.
- Steps around the model calls are a script now: `tools-local/kp-pipeline.py` (bundle, check, apply) with the writer and judge briefs in `tools-local/kp-briefs/` (local tooling, agents repo).
- Counts after it: 214 questions with key points (Core 176 of 270, Standard 38 of 635). Side-by-side build against the pushed main: only `keyPoints` differ (79 questions).
- Not done in this run, to stay under the weekly usage limit: Standard questions of the other topic files (539).

Third follow-up, 2026-12-01 (maintainer's go):

- Pipeline: `apply` collects a question a judge skipped into `rejudge.txt` for one more judge, and the judge brief makes each judge count its lines against the batch (two skips in the second follow-up).
- The 116 waiting lists (58 Core, 58 Playwright Standard; the 2 skipped lists of the second follow-up were in deleted working files, so they were written again with the rest): written again by `sonnet` from each last reason, 51 agreed by fresh judges and applied, 65 wait.
- Standard tier, 02-typescript-javascript: 36 of 107 agreed and applied, 71 wait.
- Counts: 301 questions with key points (Core 199 of 270, Standard 102 of 635). Side-by-side build against the pushed main: only `keyPoints` differ (87 questions).
- Next: the queue in the plan's "Unattended runs" (Standard tier of 03 to 11, then the waiting lists), stopped here at 87% of the weekly usage.

Standard pass, 2026-12-01 (maintainer's go to use spare quota):

- Standard tier of topics 03 to 11 (424 questions): written by `sonnet`, judged by a fresh `sonnet`, 152 agreed. Then up to two more writing rounds from each judge's reason for every list still waiting.
- A list written again can pass only because a new judge is easier. So every retried list (this pass and the earlier waiting-list pass) went to a second fresh judge, and 133 it did not agree with were removed: round 2 kept 127 of 197, round 3 kept 44 of 88, the earlier waiting pass kept 32 of 51. `kp-pipeline.py` has `redo`, `confirm` and `drop` for this.
- `apply` now reads a verdict id written as `Q0478`.
- Counts: 585 questions with key points (Core 200 of 270, Standard 385 of 635). Side-by-side build against the pushed main before the pass: only `keyPoints` differ. 275 wait, with reasons, in the maintainer's notes.

Row KPR, 2026-12-02: the 275 waiting lists written again from each reason; 93 agreed by a first judge, 38 of them also by a second, so 38 applied. Counts: 623 questions with key points (Core 201, Standard 422); 237 wait.

Calibration, 2026-12-02 (maintainer's go): do the judges' verdicts say how well a list works?

- Sample: 24 live lists, drawn with a fixed seed: 12 of the 38 kept in row KPR (two judges agreed), 12 of the other 585 (most agreed by one judge).
- Simulated learners: two `sonnet` agents saw only the titles, never the answers or the key points, and wrote a good answer (70 to 140 words) and a weak one (30 to 60 words) per question. A separate `sonnet` grader, shown the point texts without terms, marked which ideas each answer states. Then `build.term_found` matched the terms. This is a simulation, not a person typing.
- Result: the lists mark 84% of the ideas an answer states as found (90 of 107) and 21% of the ideas it does not state as found (22 of 107). KPR lists: 84% and 20%; the others: 85% and 21%.
- A third fresh `sonnet` judge with the same brief agreed with only 12 of the 24 (8 of the 12 KPR lists, 4 of the other 12), although every one had been agreed before. The lists it rejected did no worse: 87% found and 21% false hits, against 81% and 20% for the lists it agreed with.
- Reading: on this sample a judge's verdict does not predict how a list works, and a second judge adds nothing measurable. So a waiting list is not shown to be worse than a live one. Row KPR2 (the 237 waiting lists again, two judges each) is dropped. Sample of 24, one run of each agent.
- Found on the way: 25 live lists, 24 of them in 01-playwright, break the rule that two points never share a term, checked by `kp-pipeline.py` but not by `tools/content_check.py` (for example q0002: `timeout` in one point, `timeouterror` in another). Not changed here.

Simulated learners as the gate, 2026-12-02 (maintainer's go):

- Content rule 5 (two points never share a term, no term found in another point's term) moved from the writing pipeline into `tools/content_check.py`; one term removed from each of the 25 lists that broke it.
- The instrument checked on 12 more live lists, 6 answers each (three `sonnet` learner personas: brief senior, non-native mid-level, thorough British lead; a good and a weak answer each). Two `sonnet` graders marked the same 330 answer-and-idea cells independently and agreed on 97% (kappa 0.94); judges agreed on about half. Controls: with each point's most-matching term removed the lists found 47% of stated ideas instead of 80%; a list scored against another question's answers marked 1% of the cells. So the test sees a broken list, and one grader is enough.
- Rules, fixed before any bulk run (`kp-pipeline.py score` and `prune`):
  - A new list passes when its 6 answers state at least 6 of its ideas, it finds at least 70% of the ideas stated and marks at most 20% of the ideas not stated. On the 12 live lists 8 would pass.
  - A live term is dropped when it marks an idea in 2 or more answers of learners a and b that do not state it, is never the only term that finds a stated idea there, the same holds on learner c's answers, and the point keeps a term found in its answer. On the 12 live lists: 3 terms (`not equal`, `on failure`, `time out`).
- Pilot on the first 12 waiting lists: written again from the last reason, all passed the content check, 6 passed the simulated learners and were applied (q0009, q0050, q0071, q0075, q0080, q0100). The other 6 wait with the learners' numbers as the reason. Counts: 629 questions with key points.
- A judge no longer decides a list. The v0.9.12 notes said a retried list needs two judges; the next notes say what replaced that.
- Found by the simulated learners: q0111 had no stated idea in 6 answers, because 13 code-reading questions (q0080 to q0089, q0111, q0112, q0162) showed their code only inside the answer. The learners saw what a real learner sees: the title alone. Each now has the buggy code under `**What you receive:**`, which the page shows before the answer (`given()` in `src/js/answer.js`); three test names that gave the bug away (`buggy: wait after click` and two more) are neutral there.
- Live lists that fail the simulated learners are written again from a per-point reason (row KPL in the maintainer's plan); a new list replaces the old one only when it passes.
- Row KPP, 2026-12-02 (archpc): all 629 live lists tried on 6 simulated-learner answers each (53 batches, three `sonnet` learners and one `sonnet` grader per batch). 184 terms marked an idea in 2 or more answers of learners a and b that did not state it; 162 of them did the same on learner c and were removed from 131 lists. Only `keyPoints` changed; the other fields of all 1,060 questions are equal to main and the content check passes.
- Row KPL, 2026-12-02 (archpc): after row KPP, 319 of the 629 live lists still failed the simulated learners. Each was written again by a `sonnet` writer from its per-point reason, passed the content check, and was graded on the same learner answers as KPP (`reuse`; the answers depend only on the title). 119 passed and replaced the old list; for the other 200 the old list stays. Only `keyPoints` changed; the other fields of all 1,060 questions are equal to main and the content check passes.
- Row KPS, 2026-12-02 (archpc): the 231 waiting lists were written again by `sonnet` writers from their last reason (20 batches). 230 passed the content check; q0992 failed it (one term nested inside another) and still has no list. The 230 were tried on 6 new simulated-learner answers each (three `sonnet` learners and one `sonnet` grader per batch). 87 passed and were applied, so 87 more questions have key points (716 in all); 143 failed, and with q0992 the 144 stay on the waiting list, without key points, with the learners' reason. Only `keyPoints` changed; the other fields of all 1,060 questions are equal to main and the content check passes.
- Row KPS2, 2026-12-13 (archpc): the 144 lists still waiting after row KPS were written again by `sonnet` writers from the learners' last reason (12 batches). All 144 passed the content check. They were tried on 6 new simulated-learner answers each (three `sonnet` learners and one `sonnet` grader per batch). 66 passed and were applied, so 66 more questions have key points (783 of the 907 Core and Standard questions); 78 failed and stay on the waiting list, without key points, with the new reason. Only `keyPoints` changed; the other fields of all 1,062 questions are equal to main and the content check passes.
- Row KPL2, 2026-12-13 (archpc): the 783 live lists were tried on fresh simulated-learner answers (three `sonnet` learners per batch of 12, 66 batches, one `sonnet` grader per batch). 447 passed and stay; 336 failed. The 336 were written again by `sonnet` writers from the learners' reason (28 batches), all passed the content check, and were graded against the same learner answers. 122 passed; one of them ("How do you debug a test that fails only when run in parallel or in CI?") hit the leak check and keeps its old list, so 121 lists were replaced. The other 215 keep their old lists. Only `keyPoints` changed; the other fields of all 1,062 questions are equal to main, and the content and leak checks pass.
