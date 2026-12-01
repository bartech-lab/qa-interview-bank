"""Phase 6, section 7: dist/questions.json (docs/phase6-spec.md, idea 71). Written from the spec only; "FMn" is failure mode n.

setUpClass runs `python3 tools/build.py` once. Run from the repository root:
python3 -m unittest discover -s tests/tools -t .
"""
import gzip
import json
import re
import subprocess
import sys
import unittest
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
VERSION = re.compile(r"^(\d{4}\.\d{2}\.\d{2}|local)\+[0-9a-f]{12}$")
KEYS = {"id", "title", "topic", "tier", "file", "section", "body"}
STABLE = ROOT / "tests" / "fixtures" / "stable"
RELEASES = ["v0.4.0", "v0.7.0", "v0.9.9"]  # v0.5.0 and v0.6.0 shipped the same questions.json as v0.7.0 (SOURCES.txt); v0.9.9 is the first with keyPoints
# Reviewed retitles, id -> title now (tests/retitled.json, docs/phase10-spec.md).
RETITLED = json.loads((ROOT / "tests" / "retitled.json").read_text(encoding="utf-8"))["titles"]
RETIRED_IDS = []  # a retired id is never used again


def released(version):
    return json.loads(gzip.decompress((STABLE / f"questions-{version}.json.gz").read_bytes()))


def json_type(v):
    return type(v).__name__
FENCE = re.compile(r"^(\s*)(```+|~~~+)\s*(.*)$")


def source_questions():
    """id -> (file stem, slug, tier, title) read straight from topics/."""
    out = {}
    for f in sorted((ROOT / "topics").glob("*.md")):
        title = ""
        for line in f.read_text(encoding="utf-8").split("\n"):
            if line.startswith("### "):
                title = line[4:].strip()
            m = re.match(r"^Topic: (\S+) \| (Core|Standard|Niche) \| id: (q\d+)", line)
            if m:
                out[m.group(3)] = (f.stem, m.group(1), m.group(2), title)
    return out


def fence_infos(text):
    infos, inside = [], False
    for line in text.split("\n"):
        m = FENCE.match(line)
        if not m:
            continue
        if not inside:
            infos.append(m.group(3).strip())
            inside = True
        elif not m.group(3).strip():
            inside = False
    return infos


class QuestionsJson(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        r = subprocess.run([sys.executable, "tools/build.py"], cwd=ROOT, capture_output=True, text=True, timeout=600)
        if r.returncode:
            raise AssertionError("build failed:\n" + r.stdout + r.stderr)
        cls.path = ROOT / "dist" / "questions.json"
        cls.data = json.loads(cls.path.read_text(encoding="utf-8"))
        cls.src = source_questions()

    def test_top_level_fields(self):
        d = self.data
        self.assertTrue({"dataVersion", "license", "source", "questions"} <= set(d), set(d))
        self.assertRegex(d["dataVersion"], VERSION)
        self.assertEqual(d["license"], "CC BY-SA 4.0")
        self.assertEqual(d["source"], "https://github.com/bartech-lab/qa-interview-bank")
        self.assertIsInstance(d["questions"], list)

    def test_data_version_date_is_the_date_of_the_newest_commit_that_changed_topics(self):
        git = subprocess.run(["git", "log", "-1", "--format=%cd", "--date=format:%Y.%m.%d", "--", "topics"], cwd=ROOT, capture_output=True, text=True)
        utc = subprocess.run(["git", "log", "-1", "--format=%cd", "--date=format-local:%Y.%m.%d", "--", "topics"], cwd=ROOT, capture_output=True, text=True,
                             env={"TZ": "UTC", "PATH": "/usr/bin:/bin"})
        if git.returncode or not git.stdout.strip():
            self.skipTest("no git history here")
        self.assertIn(self.data["dataVersion"].split("+")[0], {git.stdout.strip(), utc.stdout.strip()})

    def test_fm114_every_question_has_at_least_the_released_fields_with_released_types_and_non_empty_text(self):
        # FM114.3: a field added later (session E) passes, so the check is "at least", not "exactly".
        for q in self.data["questions"]:
            self.assertTrue(KEYS <= set(q), (q.get("id"), KEYS - set(q)))
            for k in KEYS:
                self.assertIsInstance(q[k], str, (q["id"], k))
                self.assertTrue(q[k].strip(), (q["id"], k))

    def test_fm114_released_top_level_keys_and_question_fields_keep_their_json_types(self):
        today = {q["id"]: q for q in self.data["questions"]}
        for version in RELEASES:
            old = released(version)
            self.assertGreater(len(old["questions"]), 1000, version)
            for k, v in old.items():
                self.assertIn(k, self.data, f"{version}: top-level key {k!r} is gone")
                self.assertEqual(json_type(self.data[k]), json_type(v), f"{version}: top-level key {k!r} changed type")
            fields = set()
            for q in old["questions"]:
                fields |= set(q)
            self.assertTrue(KEYS <= fields, f"{version}: control: the released file holds the seven fields")
            for q in old["questions"]:
                now = today.get(q["id"])
                if now is None:
                    continue  # a missing id is FM110's failure, with its own message
                for k, v in q.items():
                    self.assertIn(k, now, f"{version} {q['id']}: field {k!r} is gone today")
                    self.assertEqual(json_type(now[k]), json_type(v), f"{version} {q['id']}: field {k!r} changed type")

    def test_fm110_every_released_id_exists_today_with_the_same_title_or_the_reviewed_new_one(self):
        title = {q["id"]: q["title"] for q in self.data["questions"]}
        for version in RELEASES:
            old = released(version)["questions"]
            self.assertGreater(len(old), 1000, version)
            for q in old:
                self.assertIn(q["id"], title, f"{version}: id {q['id']} is gone today")
                want = RETITLED.get(q["id"], q["title"])
                self.assertEqual(title[q["id"]], want, f"{version}: {q['id']} changed meaning")
        # control: the first two retitles (v0.5.0) exist in the oldest release under the old wording, so the table is used
        v04 = {q["id"]: q["title"] for q in released("v0.4.0")["questions"]}
        for i in ("q0176", "q0263"):
            self.assertNotEqual(v04[i], RETITLED[i], i)
            self.assertEqual(title[i], RETITLED[i], i)

    def test_fm110_no_retired_id_exists_today_and_ids_are_unique_and_well_formed(self):
        ids = [q["id"] for q in self.data["questions"]]
        for i in RETIRED_IDS:
            self.assertNotIn(i, ids, f"retired id {i} is used again")
        self.assertEqual(len(ids), len(set(ids)))
        for i in ids:
            self.assertRegex(i, r"^q\d{4}$")

    def test_fm110_a_question_added_since_the_releases_is_allowed(self):
        # FM110.4: ids in no release pass. Today's file holds at least every released id; extra ones are not checked.
        released_ids = {q["id"] for v in RELEASES for q in released(v)["questions"]}
        today = {q["id"] for q in self.data["questions"]}
        self.assertTrue(released_ids <= today)
        self.assertGreater(len(today), 0)

    def test_one_entry_per_question_of_topics_in_id_order(self):
        ids = [q["id"] for q in self.data["questions"]]
        self.assertEqual(ids, sorted(ids))
        self.assertEqual(len(ids), len(set(ids)))
        self.assertEqual(set(ids), set(self.src))
        self.assertGreater(len(ids), 1000)

    def test_fields_match_the_topics_files(self):
        for q in self.data["questions"]:
            stem, slug, tier, title = self.src[q["id"]]
            self.assertEqual(q["tier"], tier, q["id"])
            self.assertEqual(q["topic"], slug, q["id"])
            self.assertIn(q["file"].removesuffix(".md"), {stem}, q["id"])
            self.assertEqual(q["title"], title, q["id"])
            self.assertRegex(q["id"], r"^q\d{4}$")

    def test_section_is_the_heading_the_question_sits_under(self):
        q18 = next(q for q in self.data["questions"] if q["id"] == "q0018")
        self.assertIn("Locators", q18["section"])
        q19 = next(q for q in self.data["questions"] if q["id"] == "q0019")
        self.assertEqual(q18["section"], q19["section"])
        self.assertEqual(q18["file"].removesuffix(".md"), "01-playwright")

    def test_body_is_the_markdown_of_the_question(self):
        q18 = next(q for q in self.data["questions"] if q["id"] == "q0018")
        b = q18["body"]
        self.assertIn("**Say:** The recommended order is `getByRole` first", b)
        self.assertIn("**Full process:**", b)
        self.assertIn("**Source:** https://playwright.dev/docs/locators", b)
        self.assertIn("```ts", b)
        self.assertNotIn("<", b.split("**Say:**")[0].replace("<br>", ""), "no HTML wrapper before the answer")

    def test_fm32_no_run_or_seed_marks_on_any_code_fence_in_any_body(self):
        bad = []
        for q in self.data["questions"]:
            for info in fence_infos(q["body"]):
                words = info.split()
                if "run" in words or any(w.startswith("seed=") for w in words):
                    bad.append((q["id"], info))
        self.assertEqual(bad, [])

    def test_fm32_every_body_is_text_of_its_topics_file_so_no_mark_was_added_and_the_sql_answer_marks_stay(self):
        files = {f.stem: f.read_text(encoding="utf-8") for f in (ROOT / "topics").glob("*.md")}
        for q in self.data["questions"]:
            self.assertIn(q["body"].strip(), files[q["file"].removesuffix(".md")], q["id"])
        infos = [i for q in self.data["questions"] for i in fence_infos(q["body"])]
        self.assertTrue(any(i.startswith("sql answer") for i in infos))
        self.assertIn("ts", infos)

    def test_a_live_coding_question_keeps_its_starter_code_untouched(self):
        q = next(q for q in self.data["questions"] if q["id"] == "q1019")
        self.assertIn("// your code here", q["body"])
        self.assertIn("```ts\nimport assert from 'node:assert/strict';", q["body"])

    def test_the_zip_holds_the_same_questions_json(self):
        with zipfile.ZipFile(ROOT / "dist" / "qa-interview-bank.zip") as z:
            names = [n for n in z.namelist() if n.split("/")[-1] == "questions.json"]
            self.assertEqual(len(names), 1, z.namelist())
            self.assertEqual(json.loads(z.read(names[0])), self.data)


# ---- Phase 11, FM118: the build reads and strips the Verified line (docs/phase11-spec.md, sections 1 and 7). Written from the spec only. ----
import importlib.util
import shutil
import tempfile

_spec = importlib.util.spec_from_file_location("build_under_test", ROOT / "tools" / "build.py")
build = importlib.util.module_from_spec(_spec)
sys.path.insert(0, str(ROOT / "tools"))
_spec.loader.exec_module(build)


def planted(qid, title, *tail, topic="pw-core"):
    """One question as topics/ writes it, then the given closing lines (Source, Verified, a fenced block ...)."""
    return "\n".join([f"### {title}", "", f"Topic: {topic} | Core | id: {qid}", "", "**Say:** A short spoken answer.", "", "**Full process:**", "1. Step one.", "",
                      f"**Source:** https://example.com/{qid}", "", *tail])


class PlantedVerified(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp(prefix="qib-ver-"))
        self.addCleanup(shutil.rmtree, self.dir, True)

    def rows(self, text, name="01-x.md"):
        (self.dir / name).write_text(text, encoding="utf-8")
        qs, problems = build.questions(self.dir)
        self.assertEqual(problems, [])
        data = json.loads(build.questions_json(qs, "local+000000000000"))
        return {r["id"]: r for r in data["questions"]}

    def test_fm118_the_line_becomes_the_field_with_every_tool_in_order_and_a_date_only_line_has_no_tools(self):
        text = "\n".join(["# Planted", "", "## Section 1: Planted", "",
                          planted("q9001", "Two tools?", "Verified: 2026-11-30, Playwright 1.65.1, TypeScript 7.0.2", ""),
                          planted("q9002", "Date only?", "Verified: 2026-11-30", ""),
                          planted("q9003", "No line?"),
                          planted("q9004", "Four tools?", "Verified: 2026-10-01, Node 26, SQLite 3.54, TypeScript 7.0, Playwright 1.65", ""),
                          planted("q9005", "Short versions?", "Verified: 2026-11-30, Node 26, Playwright 1.65")])
        r = self.rows(text)
        self.assertEqual(r["q9001"]["verified"], {"date": "2026-11-30", "tools": [{"name": "Playwright", "version": "1.65.1"}, {"name": "TypeScript", "version": "7.0.2"}]})
        self.assertEqual(r["q9002"]["verified"], {"date": "2026-11-30", "tools": []})
        self.assertIn("verified", r["q9003"])
        self.assertIsNone(r["q9003"]["verified"])
        self.assertEqual(r["q9004"]["verified"], {"date": "2026-10-01", "tools": [
            {"name": "Node", "version": "26"}, {"name": "SQLite", "version": "3.54"}, {"name": "TypeScript", "version": "7.0"}, {"name": "Playwright", "version": "1.65"}]})
        self.assertEqual(r["q9005"]["verified"], {"date": "2026-11-30", "tools": [{"name": "Node", "version": "26"}, {"name": "Playwright", "version": "1.65"}]},
                         "the last question of a file with no newline after its Verified line is read too")

    def test_fm118_no_body_keeps_a_verified_line_and_every_body_is_still_a_slice_of_its_file(self):
        text = "\n".join(["# Planted", "", "## Section 1: Planted", "",
                          planted("q9001", "Before a question?", "Verified: 2026-11-30, Playwright 1.65.1", ""),
                          planted("q9002", "Before a section?", "Verified: 2026-11-30", ""),
                          "## Section 2: More", "",
                          planted("q9003", "Last in the file?", "Verified: 2026-11-30, TypeScript 7.0.2\n")])
        r = self.rows(text)
        self.assertEqual(len(r), 3)
        for qid, row in r.items():
            self.assertFalse([l for l in row["body"].split("\n") if l.startswith("Verified:")], qid)
            self.assertIn(row["body"].strip(), text, qid)
            self.assertIn(f"**Source:** https://example.com/{qid}", row["body"], f"{qid}: only the Verified line goes, the Source line stays")
            self.assertNotIn("2026-11-30", row["body"], qid)

    def test_fm118_a_code_block_that_prints_verified_text_keeps_it_in_the_body(self):
        text = "\n".join(["# Planted", "", "## Section 1: Planted", "",
                          planted("q9001", "Prints a line?", "```text", "Verified: 2026-01-01", "```", ""),
                          planted("q9002", "Prints one and is verified?", "```text", "Verified: 2026-01-01, Node 26", "```", "", "Verified: 2026-11-30, Playwright 1.65.1")])
        r = self.rows(text)
        self.assertIn("```text\nVerified: 2026-01-01\n```", r["q9001"]["body"])
        self.assertIsNone(r["q9001"]["verified"])
        self.assertIn("```text\nVerified: 2026-01-01, Node 26\n```", r["q9002"]["body"], "the printed line in the block stays, only the closing line goes")
        self.assertEqual(r["q9002"]["verified"], {"date": "2026-11-30", "tools": [{"name": "Playwright", "version": "1.65.1"}]})
        self.assertNotIn("2026-11-30", r["q9002"]["body"])


# ---- Phase 18, FM131 and FM137: the matching rule and key points in the build (docs/phase18-spec.md). Written from the spec only. ----
class KeyPointMatching(unittest.TestCase):
    # (term, text, found): one row per case of FM131 and per word-start / order / normalising rule of "Words used here"
    ROWS = [
        ("retr", "it retries", True),
        ("wait", "await", False),
        ("wait", "wait for it", True),
        ("auto wait", "auto-waiting", True),
        ("auto wait", "wait auto", False),
        ("auto wait", "auto and wait", False),
        ("web first", "`web-first`", True),
        ("5 s", "5 seconds", True),
        ("5 s", "15 s", False),
        ("toBeVisible", "tobevisible()", True),
        ("überprüf", "Überprüfung", True),
        ("Retr", "IT RETRIES", True),
        ("re read", "it re-reads", True),
        ("retries", "retr", False),
        # A term of several words is also found written together at a word start (2026-12-01 follow-up).
        ("set up", "the setup step", True),
        ("base url", "set baseURL in the config", True),
        ("auto wait", "autowaiting", True),
        ("set up", "a reset upload", False),
        ("set up", "it sets up", False),
        ("setup", "set up", False),
    ]

    def test_fm131_term_found_table(self):
        for term, text, found in self.ROWS:
            with self.subTest(term=term, text=text):
                self.assertIs(bool(build.term_found(term, text)), found)


class PlantedKeyPoints(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp(prefix="qib-kp-"))
        self.addCleanup(shutil.rmtree, self.dir, True)

    def rows(self, text):
        d = Path(tempfile.mkdtemp(prefix="qib-kp-", dir=self.dir))
        (d / "01-x.md").write_text(text, encoding="utf-8")
        qs, problems = build.questions(d)
        self.assertEqual(problems, [])
        return {r["id"]: r for r in json.loads(build.questions_json(qs, "local+000000000000"))["questions"]}

    KP = ["**Key points:**",
          "- Retries the check until it passes {retr | until | re-read}",
          "- The default `expect` timeout is long {expect timeout | five second}", ""]

    def file(self, with_block):
        tail = (self.KP if with_block else []) + ["Verified: 2026-11-30, Playwright 1.65.1", ""]
        return "\n".join(["# Planted", "", "## Section 1: Planted", "",
                          planted("q9001", "With points?", *tail),
                          planted("q9002", "Without points?", "Verified: 2026-11-30", "")])

    def version(self, text):
        d = Path(tempfile.mkdtemp(prefix="qib-kp-", dir=self.dir))
        (d / "01-x.md").write_text(text, encoding="utf-8")
        return build.data_version(build.questions(d)[0], root=d)

    def test_fm137_the_data_version_changes_when_key_points_are_added_or_edited(self):
        bare, with_kp = self.version(self.file(False)), self.version(self.file(True))
        edited = self.version(self.file(True).replace("until it passes", "until it is true"))
        self.assertNotEqual(bare, with_kp, "adding key points must refresh the page's offline copy")
        self.assertNotEqual(with_kp, edited, "editing a key point must refresh it too")

    def test_fm137_the_block_is_stripped_and_every_other_field_equals_the_build_without_it(self):
        with_kp, without = self.rows(self.file(True)), self.rows(self.file(False))
        for field in ("body", "title", "verified"):
            self.assertEqual(with_kp["q9001"][field], without["q9001"][field], field)
        self.assertNotIn("Key points", with_kp["q9001"]["body"])
        self.assertNotIn("{retr", with_kp["q9001"]["body"])
        self.assertEqual(with_kp["q9001"]["verified"], {"date": "2026-11-30", "tools": [{"name": "Playwright", "version": "1.65.1"}]})
        self.assertEqual(with_kp["q9002"], without["q9002"], "a question without the block is untouched")

    def test_fm137_key_points_hold_the_points_in_order_and_are_empty_without_a_block(self):
        r = self.rows(self.file(True))
        self.assertEqual(r["q9001"]["keyPoints"], [
            {"text": "Retries the check until it passes", "terms": ["retr", "until", "re-read"]},
            {"text": "The default `expect` timeout is long", "terms": ["expect timeout", "five second"]}])
        self.assertEqual(r["q9002"]["keyPoints"], [])
        self.assertEqual(self.rows(self.file(False))["q9001"]["keyPoints"], [])


if __name__ == "__main__":
    unittest.main()
