"""Phase 6, section 8: tools/content_check.py (docs/phase6-spec.md, idea 10). Written from the spec only; "FMn" is failure mode n.

Each test plants small question files in a temp directory and runs the tool on them. Run from the repository root:
python3 -m unittest discover -s tests/tools -t .
"""
import datetime
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[2]
TOOL = ROOT / "tools" / "content_check.py"
sys.path.insert(0, str(TOOL.parent))
import content_check  # noqa: E402


CHECKED = "Verified: 2026-11-30"


def block(qid, title, *, topic=True, say=True, source="https://example.com/doc", trap=True, full=True, follow=True, checked=True):
    """One question as the files in topics/ write it, with its Verified line unless checked=False. Returns the text."""
    parts = [f"### {title}", ""]
    if topic:
        parts += [f"Topic: pw-core | Core | id: {qid}", ""]
    if say:
        parts += ["**Say:** A short spoken answer.", ""]
    if full:
        parts += ["**Full process:**", "1. Step one.", ""]
    if follow:
        parts += ["**Follow-ups:**", "- *Why?* Because.", ""]
    if trap:
        parts += ["**Trap:** The answer that sounds right.", ""]
    if source is not None:
        parts += [f"**Source:** {source}", ""]
    if checked:
        parts += [CHECKED, ""]
    return "\n".join(parts)


def doc(*blocks):
    return "\n".join(["# Planted file", "", "## Section 1: Planted", ""] + list(blocks))


def line_of(text, needle):
    for i, line in enumerate(text.split("\n"), 1):
        if needle in line:
            return i
    raise AssertionError(needle)


class Base(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="qib-cc-"))
        self.addCleanup(shutil.rmtree, self.tmp, True)

    def write(self, name, text):
        p = self.tmp / name
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text, encoding="utf-8")
        return p

    def run_tool(self, *files, cwd=None):
        r = subprocess.run([sys.executable, str(TOOL), *map(str, files)], capture_output=True, text=True, cwd=cwd or ROOT, timeout=60)
        return r.returncode, r.stdout + r.stderr

    def names_line(self, out, lo, hi, qid=None, fname=None):
        """The output names the file, the id (when there is one) and a line inside [lo, hi]."""
        if fname:
            self.assertIn(fname, out)
        if qid:
            self.assertIn(qid, out)
        ints = [int(n) for n in re.findall(r"\b(\d+)\b", out)]
        self.assertTrue(any(lo <= n <= hi for n in ints), f"no line number in {lo}..{hi} in:\n{out}")


class CleanFiles(Base):
    def test_a_topic_file_given_as_a_relative_path_is_checked(self):
        # A review session checks one file: "python3 tools/content_check.py topics/13-live-coding.md" from the repository root.
        code, out = self.run_tool("topics/13-live-coding.md", cwd=ROOT)
        self.assertEqual(code, 0, out)
        self.assertRegex(out, r"content_check: [1-9]\d* questions")  # any non-zero count: the file was found and parsed
        self.assertIn("Verified: 0", out)

    def test_clean_file_exits_0(self):
        p = self.write("ok.md", doc(block("q9001", "What is a flaky test?"), block("q9002", "What is a fixture?")))
        code, out = self.run_tool(p)
        self.assertEqual(code, 0, out)

    def test_a_question_with_only_topic_and_say_passes(self):
        p = self.write("min.md", doc(block("q9001", "Minimal?", trap=False, full=False, follow=False, source=None)))
        code, out = self.run_tool(p)
        self.assertEqual(code, 0, out)

    def test_http_and_https_sources_pass(self):
        p = self.write("src.md", doc(block("q9001", "First?", source="https://example.com/a"), block("q9002", "Second?", source="http://example.com/b")))
        code, out = self.run_tool(p)
        self.assertEqual(code, 0, out)

    def test_the_real_bank_passes_without_arguments(self):
        code, out = self.run_tool()
        self.assertEqual(code, 0, out)

    def test_titles_that_differ_in_a_digit_or_a_space_are_not_duplicates(self):
        p = self.write("near.md", doc(block("q9001", "Is it A1?"), block("q9002", "Is it A2?"), block("q9003", "Set up CI"), block("q9004", "Setup CI")))
        code, out = self.run_tool(p)
        self.assertEqual(code, 0, out)

    def test_info_lines_count_questions_lacking_trap_full_process_follow_ups_and_source(self):
        text = doc(
            block("q9001", "One?", trap=False, full=False, follow=False, source=None),
            block("q9002", "Two?", trap=False, full=False, source=None),
            block("q9003", "Three?", trap=False, source=None),
            block("q9004", "Four?", source=None),
        )
        p = self.write("info.md", text)
        code, out = self.run_tool(p)
        self.assertEqual(code, 0, out)  # information only: never a failure
        want = {"Trap": 3, "Full process": 2, "Follow-ups": 1, "Source": 4}
        for name, n in want.items():
            lines = [l for l in out.split("\n") if name.lower() in l.lower()]
            self.assertTrue(lines, f"no line about {name} in:\n{out}")
            self.assertTrue(any(re.search(rf"\b{n}\b", l) for l in lines), f"{name}: {n} not on its line:\n{out}")


class Failures(Base):
    def test_fm31_missing_say_exits_1_naming_file_line_and_id(self):
        text = doc(block("q9001", "Fine?"), block("q9002", "No say here?", say=False))
        p = self.write("nosay.md", text)
        code, out = self.run_tool(p)
        self.assertEqual(code, 1, out)
        lo = line_of(text, "### No say here?")
        self.names_line(out, lo, len(text.split("\n")), "q9002", "nosay.md")
        self.assertNotIn("q9001", out)

    def test_fm31_missing_topic_line_exits_1_naming_file_and_line(self):
        text = doc(block("q9001", "Fine?"), block("q9002", "No topic here?", topic=False))
        p = self.write("notopic.md", text)
        code, out = self.run_tool(p)
        self.assertEqual(code, 1, out)
        lo = line_of(text, "### No topic here?")
        self.names_line(out, lo, len(text.split("\n")), None, "notopic.md")

    def test_fm31_duplicate_titles_after_lowercase_and_removing_punctuation_exit_1_naming_both_ids(self):
        text = doc(block("q9001", "What is `getByRole`?"), block("q9002", "Something else?"), block("q9003", "what is getByRole!"))
        p = self.write("dup.md", text)
        code, out = self.run_tool(p)
        self.assertEqual(code, 1, out)
        self.assertIn("dup.md", out)
        self.assertIn("q9001", out)
        self.assertIn("q9003", out)
        self.assertNotIn("q9002", out)

    def test_fm31_duplicate_titles_in_two_files_given_together(self):
        a = self.write("a.md", doc(block("q9001", "Same title?")))
        b = self.write("b.md", doc(block("q9002", "SAME TITLE")))
        code, out = self.run_tool(a, b)
        self.assertEqual(code, 1, out)
        self.assertIn("q9001", out)
        self.assertIn("q9002", out)
        code, out = self.run_tool(a)
        self.assertEqual(code, 0, "one file alone has no duplicate:\n" + out)

    def test_fm31_source_without_http_exits_1_naming_file_line_and_id(self):
        for bad in ("www.x.com", "[docs](docs/x.md)", "[x](www.x.com/a)"):
            with self.subTest(source=bad):
                text = doc(block("q9001", "Fine?"), block("q9002", "Bad source?", source=bad))
                p = self.write("badsrc.md", text)
                code, out = self.run_tool(p)
                self.assertEqual(code, 1, out)
                self.names_line(out, line_of(text, "### Bad source?"), len(text.split("\n")), "q9002", "badsrc.md")
                self.assertNotIn("q9001", out)

    def test_fm31_source_with_another_scheme_such_as_ftp_exits_1(self):
        text = doc(block("q9001", "Fine?"), block("q9002", "Ftp source?", source="ftp://example.com/file"))
        p = self.write("ftp.md", text)
        code, out = self.run_tool(p)
        self.assertEqual(code, 1, out)
        self.assertIn("q9002", out)

    def test_fm31_all_three_planted_in_one_run_each_named(self):
        text = doc(
            block("q9001", "Twin title?"),
            block("q9002", "No say?", say=False),
            block("q9003", "twin title"),
            block("q9004", "Bad link?", source="www.x.com"),
        )
        p = self.write("all.md", text)
        code, out = self.run_tool(p)
        self.assertEqual(code, 1, out)
        for qid in ("q9001", "q9002", "q9003", "q9004"):
            self.assertIn(qid, out)

    def test_a_clean_file_beside_a_bad_one_does_not_hide_the_failure(self):
        good = self.write("good.md", doc(block("q9001", "Good one?")))
        bad = self.write("bad.md", doc(block("q9002", "Bad one?", say=False)))
        code, out = self.run_tool(good, bad)
        self.assertEqual(code, 1, out)
        self.assertIn("bad.md", out)
        self.assertIn("q9002", out)

    def test_without_arguments_it_checks_every_topics_file_next_to_the_tool(self):
        tree = self.tmp / "repo"
        (tree / "tools").mkdir(parents=True)
        shutil.copy(TOOL, tree / "tools" / "content_check.py")
        shutil.copy(ROOT / "tools" / "build.py", tree / "tools" / "build.py")  # the Verified parser and the tool table are the build's (phase 11)
        (tree / "src").mkdir()
        shutil.copy(ROOT / "src" / "tool-versions.json", tree / "src" / "tool-versions.json")
        (tree / "topics").mkdir()
        (tree / "topics" / "01-a.md").write_text(doc(block("q9001", "Fine?")), encoding="utf-8")
        (tree / "topics" / "02-b.md").write_text(doc(block("q9002", "Broken?", say=False)), encoding="utf-8")
        r = subprocess.run([sys.executable, str(tree / "tools" / "content_check.py")], capture_output=True, text=True, cwd=tree, timeout=60)
        out = r.stdout + r.stderr
        self.assertEqual(r.returncode, 1, out)
        self.assertIn("02-b.md", out)
        self.assertIn("q9002", out)
        (tree / "topics" / "02-b.md").write_text(doc(block("q9002", "Fixed?")), encoding="utf-8")
        r = subprocess.run([sys.executable, str(tree / "tools" / "content_check.py")], capture_output=True, text=True, cwd=tree, timeout=60)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)


# ---- Phase 11, FM120: the Verified line rules (docs/phase11-spec.md, section 6). The tool table is src/tool-versions.json of this repository:
# Playwright 1.65, TypeScript 7.0, Node 26, SQLite 3.54 (at least). A file named 13-live-coding.md is a reviewed file.
def verified(text, line, after=None):
    """The block text with a Verified line as its last line, optionally followed by one more line."""
    text = text.rstrip("\n").removesuffix(CHECKED).rstrip("\n")  # the line under test replaces the block's own
    out = text + "\n\n" + line + "\n"
    return out + ("\n" + after + "\n" if after else "")


class VerifiedLine(Base):
    def one(self, line, name="notes.md", after=None):
        text = doc(block("q9001", "Fine one?"), verified(block("q9002", "Checked one?"), line, after))
        p = self.write(name, text)
        code, out = self.run_tool(p)
        return code, out, text

    def missing(self, out):
        """The number the output gives for questions without a Verified line: right after the word Verified ("Verified: 3") or before "questions ... Verified"."""
        for l in out.split("\n"):
            m = re.search(r"verified[^\d\n]*(\d+)", l, re.I) or re.search(r"(\d+)\s+questions?[^\d\n]*verified", l, re.I)
            if m:
                return int(m.group(1))
        self.fail(f"no count of questions without a Verified line in:\n{out}")

    def test_fm120_lines_that_pass(self):
        for line in ("Verified: 2026-11-30", "Verified: 2026-11-30, Playwright 1.65.1", "Verified: 2026-11-30, Playwright 1.65.1, TypeScript 7.0.2",
                     "Verified: 2024-02-29", "Verified: 2026-11-30, Node 26.13.1", "Verified: 2026-11-30, Node 26", "Verified: 2026-11-30, Playwright 1.65",
                     "Verified: 2026-11-30, Playwright 1.64.1", "Verified: 2026-11-30, SQLite 3.54.0"):
            with self.subTest(line=line):
                code, out, _ = self.one(line)
                self.assertEqual(code, 0, out)

    def test_fm120_rule_1_a_verified_line_that_is_not_the_last_line_names_file_line_and_id(self):
        code, out, text = self.one("Verified: 2026-11-30", after="**Trap:** a late trap line")
        self.assertEqual(code, 1, out)
        self.names_line(out, line_of(text, "### Checked one?"), line_of(text, "**Trap:** a late trap line"), "q9002", "notes.md")
        self.assertNotIn("q9001", out)

    def test_fm120_rule_2_a_line_that_does_not_match_the_format_names_file_line_and_id(self):
        for bad in ("Verified: 30.11.2026", "Verified: 2026-11-30 Playwright 1.65", "Verified: 2026-11-30, Playwright", "Verified: 2026-11-30, Playwright 1.65.1.2",
                    "Verified: 2026-11-30, Playwright v1.65", "Verified: 2026-11-30,", "Verified:2026-11-30", "Verified: 2026-1-3"):
            with self.subTest(line=bad):
                code, out, text = self.one(bad)
                self.assertEqual(code, 1, out)
                self.names_line(out, line_of(text, "### Checked one?"), line_of(text, bad), "q9002", "notes.md")
                self.assertNotIn("q9001", out)

    def test_fm120_rule_3_a_date_that_does_not_exist_or_lies_in_the_future(self):
        for bad in ("Verified: 2026-02-30", "Verified: 2026-02-29", "Verified: 2026-13-01", "Verified: 2099-01-01"):
            with self.subTest(line=bad):
                code, out, text = self.one(bad)
                self.assertEqual(code, 1, out)
                self.names_line(out, line_of(text, "### Checked one?"), line_of(text, bad), "q9002", "notes.md")

    def test_fm120_rule_3_a_date_may_be_one_day_ahead_and_no_more(self):
        # GitHub's clock is UTC: a line written just after midnight east of it carries a date that GitHub does not have yet.
        class NewYearsEve(datetime.date):
            @classmethod
            def today(cls):
                return cls(2026, 12, 31)

        for day, problems in (("2026-12-31", 0), ("2027-01-01", 0), ("2027-01-02", 1)):
            with self.subTest(day=day), mock.patch.object(datetime, "date", NewYearsEve):
                found = content_check.verified_problems(f"**Say:** Short.\n\nVerified: {day}", {})
                self.assertEqual(len(found), problems, found)

    def test_fm120_rule_4_a_tool_that_is_not_in_the_table_or_is_written_in_another_case(self):
        for bad in ("Verified: 2026-11-30, Playwrite 1.65", "Verified: 2026-11-30, playwright 1.65", "Verified: 2026-11-30, Playwright 1.65.1, Cypress 13"):
            with self.subTest(line=bad):
                code, out, text = self.one(bad)
                self.assertEqual(code, 1, out)
                self.names_line(out, line_of(text, "### Checked one?"), line_of(text, bad), "q9002", "notes.md")

    def test_fm120_rule_5_a_version_above_the_table_at_the_precision_of_its_entry(self):
        for bad in ("Verified: 2026-11-30, Playwright 9.0", "Verified: 2026-11-30, Playwright 1.66", "Verified: 2026-11-30, Playwright 1.100.0",
                    "Verified: 2026-11-30, Node 27", "Verified: 2026-11-30, TypeScript 8.0.1"):
            with self.subTest(line=bad):
                code, out, text = self.one(bad)
                self.assertEqual(code, 1, out)
                self.names_line(out, line_of(text, "### Checked one?"), line_of(text, bad), "q9002", "notes.md")

    def test_fm120_rule_6_a_missing_line_fails_in_every_topic_file(self):
        # Gate 4 is met: every topic file is reviewed, so a new file (14-*.md) needs the line from its first question.
        text = doc(verified(block("q9001", "Has the line?"), "Verified: 2026-11-30"), block("q9002", "Has no line?", checked=False))
        for name in ("13-live-coding.md", "14-new-topic.md"):
            with self.subTest(file=name):
                code, out = self.run_tool(self.write(name, text))
                self.assertEqual(code, 1, out)
                self.names_line(out, line_of(text, "### Has no line?"), len(text.split("\n")), "q9002", name)
                self.assertNotIn("q9001", out)
        full = self.write("sub/13-live-coding.md", doc(verified(block("q9003", "Both lines?"), "Verified: 2026-11-30")))
        code, out = self.run_tool(full)
        self.assertEqual(code, 0, "control: a reviewed file whose every question has the line passes\n" + out)

    def test_fm120_a_comment_line_inside_a_code_block_does_not_end_the_question(self):
        # A "# " line in a yaml or bash block is code, not a file heading (q0063 and q0267 lost their Verified line this way).
        body = block("q9001", "Comment in code?").replace("**Full process:**\n1. Step one.",
                                                         "**Full process:**\n```yaml\n# a comment, not a heading\nname: CI\n```")
        p = self.write("13-live-coding.md", doc(verified(body, "Verified: 2026-11-30")))
        code, out = self.run_tool(p)
        self.assertEqual(code, 0, out)
        self.assertEqual(self.missing(out), 0, out)

    def test_fm120_it_prints_how_many_questions_have_no_verified_line(self):
        text = doc(verified(block("q9001", "One?"), "Verified: 2026-11-30"), block("q9002", "Two?", checked=False), block("q9003", "Three?", checked=False), block("q9004", "Four?", checked=False))
        p = self.write("count.md", text)
        code, out = self.run_tool(p)
        self.assertEqual(code, 1, out)  # rule 6: a missing line fails, and the count is still printed
        self.assertEqual(self.missing(out), 3, out)
        q = self.write("count2.md", doc(verified(block("q9005", "One?"), "Verified: 2026-11-30"), verified(block("q9006", "Two?"), "Verified: 2026-11-30")))
        code, out = self.run_tool(q)
        self.assertEqual(code, 0, out)
        self.assertEqual(self.missing(out), 0, out)


# ---- Phase 18, FM131 and FM138: key points (docs/phase18-spec.md). Written from the spec only. ----
def kp_question(qid, title, say, points, *, after_verified=False, between=None, source="https://example.com/doc"):
    """One question with a key-points block. `points` is a list of (text, [terms]); the line is "- text {t1 | t2}".
    after_verified puts the block after the Verified line; between puts one line between the block and the Verified line."""
    lines = [f"- {text} {{{' | '.join(terms)}}}" if terms is not None else f"- {text}" for text, terms in points]
    kp = "**Key points:**\n" + "\n".join(lines) + "\n"
    head = f"### {title}\n\nTopic: pw-core | Core | id: {qid}\n\n**Say:** {say}\n\n**Source:** {source}\n\n"
    if after_verified:
        return head + CHECKED + "\n\n" + kp
    return head + kp + "\n" + (between + "\n\n" if between else "") + CHECKED + "\n"


CONTROL = ("Control point", ["spoken"])   # always found: the say text of kp_question calls below starts with "A spoken answer"


class KeyPoints(Base):
    def run_one(self, text, other=None):
        blocks = [block("q9001", "Fine one?")] + ([other] if other else []) + [text]
        p = self.write("kp.md", doc(*blocks))
        return self.run_tool(p)

    def test_fm138_a_valid_block_passes_from_2_to_6_points_and_a_3_letter_term(self):
        words = ["alpha", "bravo", "charlie", "delta", "echo", "foxtrot"]
        for n in (2, 6):
            with self.subTest(points=n):
                pts = [(f"Point {i}", [words[i]]) for i in range(n)]
                code, out = self.run_one(kp_question("q9002", "Valid block?", "A spoken answer: " + " ".join(words) + ".", pts))
                self.assertEqual(code, 0, out)
        code, out = self.run_one(kp_question("q9002", "Three letters?", "A spoken answer about dns.", [("Names", ["dns"]), CONTROL]))
        self.assertEqual(code, 0, out)

    def test_fm138_each_content_rule_broken_once_fails_that_question_only(self):
        spoken = "A spoken answer."
        cases = {
            "rule 1: block after the Verified line": kp_question("q9002", "Late block?", spoken, [CONTROL, ("Another", ["answer"])], after_verified=True),
            "rule 1: a line between the block and the Verified line": kp_question("q9002", "Gap block?", spoken, [CONTROL, ("Another", ["answer"])], between="**Trap:** a late trap"),
            "rule 1: a point line without {terms}": kp_question("q9002", "No braces?", spoken, [CONTROL, ("Another", None)]),
            "rule 2: 1 point": kp_question("q9002", "One point?", spoken, [CONTROL]),
            "rule 2: 7 points": kp_question("q9002", "Seven points?", spoken, [(f"Point {i}", ["spoken"]) for i in range(7)]),
            "rule 2: a 2-letter term": kp_question("q9002", "Short term?", "A spoken answer about ab.", [CONTROL, ("Short", ["ab"])]),
            "rule 3: a point not in the answer": kp_question("q9002", "Missing point?", spoken, [CONTROL, ("Absent", ["zebra"])]),
            "rule 4: a point found in the title": kp_question("q9002", "Why does Playwright retry?", "A spoken answer about playwright.", [CONTROL, ("The tool", ["playwright"])]),
            "rule 5: a term shared by two points": kp_question("q9002", "Shared term?", "A spoken answer about retries.", [("Retries", ["retr", "again"]), ("Retry count", ["count", "retr"])]),
            "rule 5: a term found in another point's term": kp_question("q9002", "Nested term?", "A spoken answer about a timeout error.", [("Waits", ["timeout"]), ("The error", ["timeout error"])]),
        }
        for name, text in cases.items():
            with self.subTest(case=name):
                code, out = self.run_one(text)
                self.assertEqual(code, 1, out)
                self.assertIn("q9002", out)
                self.assertNotIn("q9001", out)
                if "after the Verified" not in name:   # the old Verified-last rule already fails that one, with its own message
                    self.assertRegex(out, r"(?i)key", "the message names the key points")

    def test_fm138_rule_5_control_terms_that_share_only_a_word_start_in_the_text_pass(self):
        # control for rule 5: `time limit` starts with the letters of `timeout`'s first word part, yet neither term is found in the other
        code, out = self.run_one(kp_question("q9002", "Two ideas?", "A spoken answer about a timeout and a time limit.", [("Waits", ["timeout"]), ("Limit", ["time limit"])]))
        self.assertEqual(code, 0, out)

    def test_fm138_the_title_rule_names_the_question_when_the_point_is_only_in_the_title(self):
        # control for rule 4: the same point, with a title that does not hold the term, passes
        code, out = self.run_one(kp_question("q9002", "Why does a tool retry?", "A spoken answer about playwright.", [CONTROL, ("The tool", ["playwright"])]))
        self.assertEqual(code, 0, out)


if __name__ == "__main__":
    unittest.main()
