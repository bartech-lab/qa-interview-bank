"""tools/types_check.py: which type errors fail the check, and which blocks it picks.

Run from the repository root: python3 -m unittest tests.tools.test_types_check -v
"""
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
import types_check  # noqa: E402

TEXT = """### A task

Topic: pw-general | Core | id: q9001

```ts
await page.goto('/');
```

```tsx
import { useState } from 'react';
```

```ts
export {};
declare global { interface Window { ready?: boolean } }
```

```ts
test('elided', async () => {
  ...
});
```
"""


class Blocks(unittest.TestCase):
    def test_reads_tsx_as_tsx_marks_fragments_and_skips_elided_code(self):
        with tempfile.TemporaryDirectory() as d:
            path = Path(d) / "02-x.md"
            path.write_text(TEXT, encoding="utf-8")
            got = types_check.blocks(path)
        self.assertEqual({k: (lang, frag) for k, (lang, _, frag) in got.items()}, {
            "02-x:q9001:0": ("ts", True), "02-x:q9001:1": ("tsx", False), "02-x:q9001:2": ("ts", False)})


class Judge(unittest.TestCase):
    def judge(self, errors, expected=None, fragments=frozenset()):
        return types_check.judge({"a", "b"}, errors, fragments, expected or {})

    def test_missing_module_is_accepted_and_marks_the_block_partly_checked(self):
        self.assertEqual(self.judge([("a", "TS2307", "x")]), ([], {"a"}))

    def test_implicit_any_is_accepted_only_next_to_a_missing_module(self):
        problems, _ = self.judge([("a", "TS2307", "x"), ("a", "TS7006", "y"), ("b", "TS7006", "z")])
        self.assertEqual(problems, ["b: TS7006 z"])

    def test_unknown_name_is_accepted_only_in_a_fragment(self):
        problems, partly = self.judge([("a", "TS2304", "User"), ("b", "TS2304", "User")], fragments={"a"})
        self.assertEqual((problems, partly), (["b: TS2304 User"], {"a"}))

    def test_a_real_error_in_a_partly_checked_block_fails(self):
        problems, _ = self.judge([("a", "TS2307", "x"), ("a", "TS2551", "no toHaveTxt")])
        self.assertEqual(problems, ["a: TS2551 no toHaveTxt"])

    def test_expected_block_must_still_fail_and_must_exist(self):
        problems, _ = self.judge([("a", "TS2729", "early")], {"a": "r", "b": "r", "gone": "r"})
        self.assertEqual(sorted(problems), [
            "b: in EXPECTED but has no type error now; remove it from EXPECTED",
            "gone: in EXPECTED but not a checked block",
        ])


if __name__ == "__main__":
    unittest.main()
