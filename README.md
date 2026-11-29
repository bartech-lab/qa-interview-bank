# QA Interview Bank

[![Latest release](https://img.shields.io/github/v/release/bartech-lab/qa-interview-bank)](https://github.com/bartech-lab/qa-interview-bank/releases/latest)

About 1,000 interview questions for QA and test automation roles. Each one has a short answer to say out loud, the common trap, a full explanation and the likely follow-up questions.

Topics: Playwright, TypeScript and JavaScript, API testing, SQL, testing fundamentals, framework design and flaky tests, CI/CD and Docker, AI in QA, mobile, performance, security and accessibility, agile and leadership, and live-coding tasks.

**Try it now:** [bartech-lab.github.io/qa-interview-bank](https://bartech-lab.github.io/qa-interview-bank/). After one visit it also opens without a network.

![Home: today's mix of questions, the interview-date plan, and progress per topic](https://raw.githubusercontent.com/bartech-lab/qa-interview-bank/main/docs/media/home.png)

## Open it

Or keep your own copy: download `qa-interview-bank.zip` from the latest [release](https://github.com/bartech-lab/qa-interview-bank/releases/latest), unzip it and double-click `index.html`.

Or build it yourself. You need Python 3.9 or newer (`python3 --version` shows it). Nothing else.

1. Get the files: on GitHub press **Code → Download ZIP** and unzip it, or run `git clone https://github.com/bartech-lab/qa-interview-bank.git`.
2. In a terminal, inside that folder, run:

   ```sh
   python3 tools/build.py
   ```

   It prints a line starting `OK: 1057 questions -> dist/index.html`. It also writes `dist/qa-interview-bank.zip`, the same page packed with the Markdown, for sharing.
3. Double-click `dist/index.html`. It opens in your browser and works offline.

On Windows, use `py tools/build.py` if `python3` is not found.

## Use it

- **Learn**: pick a topic, then read question by question. The arrow keys move between questions. Press **Mark as known** when you can answer it.
- **Quiz**: pick topics, which tiers and how many questions. Answer out loud, press Space to reveal, then 1 (didn't know), 2 (shaky) or 3 (knew it). At the end you can repeat the ones you missed.
  - Before the answer you can say how sure you are: **Sure**, **Unsure** or **Guess**. A question you were sure about and then didn't know comes back first.
  - Pick topics from the list, by role (Manual QA, Automation, SDET, Lead), or paste a job ad: the page finds its topics. The ad stays in your browser.
  - **Mock interview**: a clock runs while you answer, a structure guide, then the model answer.
  - **Timed exam**: a set of questions against one clock (15, 30 or 60 minutes). Jump between them with the question map, change a rating until you finish, then see a score per topic.
  - In a quiz or mock interview the follow-up questions come one at a time, the way an interviewer asks them.
  - **Live-coding rehearsal**: up to five coding tasks against one clock, with prompts to think out loud.
- **Review**: questions due again, the ones you rated Shaky or Didn't know, and your notes. A question you didn't know 3 times asks you to read it slowly and write a note.
- **Study plan** (home): 1 week for the Core questions, 1 month for Core and Standard, 3 months for everything. It shows how many you have seen and know, whether you are on track, and the pace to finish.
- After a break, when more reviews are due than your daily goal, home offers to spread them over the next days, weakest first.
- **Readiness** (home): each topic's share of Core and Standard questions you know and that are not due again, weakest topic first, with a Practise button.
- **Activity** (home): what you practised over the last 26 weeks. No streak to keep.
- **Search all topics** (home): words and filters such as `tier:core is:shaky`, `is:due` or `topic:sql`; put a minus sign before one to leave it out. Quiz the results in one go, or share them: **Share these N** gives a link that opens the same list on a friend's page (your own cards stay out of it).
- **Cheat sheet** (Learn, any topic): the short answers and traps of a topic on one page, ready to print or save as PDF.
- **My cards**: add your own questions, for example from a company's interview, with a note per company. They go into Export progress.
- **Locator drill** (in Learn, Playwright): type a Playwright locator and see what it matches on a real page.
- **Copy prompt for a chat** (under every answer): the question, the model answer and your answer as one text to paste into any AI chat for feedback. Nothing is sent from the page.
- **Anki**: **Download for Anki** (bottom of home) gives a file Anki 2.1.54 or newer imports with File, Import. Importing a newer file updates the same cards. Anki 25.7.3 or newer files them under the deck QA Interview Bank; older Anki needs that deck made first. CI imports the file into Anki 2.1.54, 25.7.3 and the newest Anki on every push.

### What it looks like

| Learn: a short answer to say out loud, the common trap, then the details | Quiz: rate each answer, and spaced review brings it back |
|---|---|
| ![A Playwright question in Learn](https://raw.githubusercontent.com/bartech-lab/qa-interview-bank/main/docs/media/learn.png) | ![A quiz question with its answer revealed and the three rating buttons](https://raw.githubusercontent.com/bartech-lab/qa-interview-bank/main/docs/media/quiz.png) |
| **Run TypeScript in the page: the output is what Node prints** | **SQL tasks: run your query on sample tables, then Check it against the worked answer** |
| ![A live-coding task solved in the editor; Run prints "reverse: ok"](https://raw.githubusercontent.com/bartech-lab/qa-interview-bank/main/docs/media/run-code.png) | ![A SQL query checked: "Correct: your result matches the worked answer"](https://raw.githubusercontent.com/bartech-lab/qa-interview-bank/main/docs/media/sql-check.png) |
| **Job ad: paste an ad and the page picks its topics** | **Live-coding rehearsal: one clock and think-aloud prompts** |
| ![A pasted job ad with 11 matched topics](https://raw.githubusercontent.com/bartech-lab/qa-interview-bank/main/docs/media/job-ad.png) | ![A rehearsal task with the clock, a think-aloud prompt and the editor](https://raw.githubusercontent.com/bartech-lab/qa-interview-bank/main/docs/media/rehearsal.png) |
| **Study plan: seen, known, on track and the pace to finish** | **Before the answer: how sure are you?** |
| ![The 1-month study plan on home: a progress bar, 205 of 897 seen, 25 ahead of plan, and the pace to finish](https://raw.githubusercontent.com/bartech-lab/qa-interview-bank/main/docs/media/study-plan.png) | ![A quiz question before reveal, with Show answer and the Sure, Unsure and Guess buttons](https://raw.githubusercontent.com/bartech-lab/qa-interview-bank/main/docs/media/confidence.png) |
| **Timed exam: one clock and a map of the questions** | **Readiness: the weakest topic first** |
| ![A timed exam on question 6 of 20, the clock at 30:00 and a map with five rated questions](https://raw.githubusercontent.com/bartech-lab/qa-interview-bank/main/docs/media/timed-exam.png) | ![Readiness on home: each topic's percentage ready with a bar and a Practise button, API testing first](https://raw.githubusercontent.com/bartech-lab/qa-interview-bank/main/docs/media/readiness.png) |
| **Search every topic with filters, then quiz or share the results** | **A cheat sheet per topic, ready to print** |
| ![Searching all topics for tier:core is:shaky: 9 questions with Quiz these 9 and Share these 9 buttons](https://raw.githubusercontent.com/bartech-lab/qa-interview-bank/main/docs/media/search.png) | ![The Playwright cheat sheet: short answers and traps, with Print or save as PDF](https://raw.githubusercontent.com/bartech-lab/qa-interview-bank/main/docs/media/cheat-sheet.png) |

All of it runs in your browser, with no server: TypeScript in a worker, SQL in SQLite compiled to WebAssembly, locators in Playwright's own locator engine. Playwright tests themselves cannot run in a page; those tasks get the editor, a timer and the worked answer to compare with.

**Locator drill**: type a locator and see what it matches. Here `getByLabel('Email')` also matches the checkbox label, and `exact: true` narrows it to the field.

![Typing three Playwright locators in the drill; the matched elements light up](https://raw.githubusercontent.com/bartech-lab/qa-interview-bank/main/docs/media/locator-drill.gif)

<img src="https://raw.githubusercontent.com/bartech-lab/qa-interview-bank/main/docs/media/phone-dark.png" width="260" alt="The home page on a phone, in dark mode">

Your progress stays in this browser only. A copy opened from another folder or another browser starts empty.

The answers are written as a script you can say in first person. Where an answer depends on your own experience, it tells you to say what you really did. Never claim experience you do not have.

## Core, Standard, Niche

- **Core**: the topic appears in 30% or more of 500+ QA job ads scanned in November 2026, or it is set to Core by hand. Start here.
- **Standard**: in 10 to 30% of those ads.
- **Niche**: under 10%. Read it when a job ad names the topic.

[docs/tiers.md](docs/tiers.md) lists every topic with its share of ads.

## Found a mistake?

Under every answer there is a **Report a problem with this answer** link. It opens a GitHub issue with the question and its id filled in. Add a link that shows the correct fact.

## Change the questions

The questions are plain Markdown in `topics/`, one file per topic. [CONTRIBUTING.md](CONTRIBUTING.md) shows the format, the checks to run and how to propose a change.

Every release also carries `questions.json`: all questions with their ids, topics and tiers, for reuse under CC BY-SA 4.0.

## Licence

Code: MIT ([LICENSE](LICENSE)). Questions and answers: CC BY-SA 4.0 ([LICENSE-CONTENT.md](LICENSE-CONTENT.md)). Fonts: SIL Open Font License 1.1, with the text at the end of `index.html` and in [src/fonts/OFL.txt](src/fonts/OFL.txt).
