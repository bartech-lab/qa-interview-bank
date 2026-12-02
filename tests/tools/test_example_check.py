"""tools/example_check.py: every ts block outside a Starter has a MANIFEST entry, so a new example cannot go unrun.

Run from the repository root: python3 -m unittest tests.tools.test_example_check -v
"""
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
import example_check  # noqa: E402

TEXT = """## Section

```ts
export const shared = 1;
```

### A task

Topic: pw-general | Core | id: q9001

**Starter:** shown when the task opens.

```ts
// your code here
```

**Full process:**

```ts
broken();
```

```ts
fixed();
```

### Plain

Topic: pw-general | Core | id: q9002

**Say:** no code.
"""
GOOD = {"## Section": ["tests/support/shared.ts"], "q9001": [example_check.skip("broken on purpose"), "tests/q9001.spec.ts"]}


class Plan(unittest.TestCase):
    def test_files_follow_the_manifest_and_skip_the_starter(self):
        files, problems = example_check.plan(TEXT, GOOD)
        self.assertEqual(problems, [])
        self.assertEqual(files, {"tests/support/shared.ts": "export const shared = 1;\n", "tests/q9001.spec.ts": "fixed();\n"})

    def test_a_question_missing_from_the_manifest_fails(self):
        _, problems = example_check.plan(TEXT, {"## Section": GOOD["## Section"]})
        self.assertEqual(problems, ["q9001: 2 ts block(s) not in MANIFEST; give each a file or a skip reason"])

    def test_a_block_count_that_differs_fails(self):
        _, problems = example_check.plan(TEXT, {**GOOD, "q9001": ["tests/q9001.spec.ts"]})
        self.assertEqual(problems, ["q9001: 2 ts block(s), MANIFEST lists 1"])

    def test_a_manifest_entry_without_blocks_fails(self):
        _, problems = example_check.plan(TEXT, {**GOOD, "q9002": ["tests/q9002.spec.ts"]})
        self.assertEqual(problems, ["q9002: in MANIFEST but has no ts block in the file"])

    def test_the_real_file_matches_the_manifest(self):
        _, problems = example_check.plan((ROOT / "topics" / "13-live-coding.md").read_text(encoding="utf-8"))
        self.assertEqual(problems, [])


if __name__ == "__main__":
    unittest.main()
