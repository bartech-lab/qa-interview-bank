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
RELEASES = ["v0.4.0", "v0.7.0"]  # v0.5.0 and v0.6.0 shipped the same questions.json as v0.7.0 (SOURCES.txt)
# Reviewed retitles (docs/phase10-spec.md): id -> title since v0.5.0. A later retitle adds a row here and in stability.md.
RETITLED = {
    "q0176": "Explain generics in TypeScript.",
    "q0263": "What is Supertest, and how would you approach it?",
}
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
                want = RETITLED.get(q["id"], q["title"]) if version == "v0.4.0" else q["title"]
                self.assertEqual(title[q["id"]], want, f"{version}: {q['id']} changed meaning")
        # control: both reviewed retitles exist in the oldest release under the old wording, so the table is used
        v04 = {q["id"]: q["title"] for q in released("v0.4.0")["questions"]}
        for i, new in RETITLED.items():
            self.assertNotEqual(v04[i], new, i)
            self.assertEqual(title[i], new, i)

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


if __name__ == "__main__":
    unittest.main()
