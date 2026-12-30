#!/usr/bin/env python3
"""Runs the code examples of topics/13-live-coding.md, so an answer whose code no longer works fails CI.

Each ```ts block outside a Starter gets a file in MANIFEST below, or a skip with its reason. The script writes the
files into .example-check/ (git-ignored, inside the repository so the files find its @playwright/test), runs the
Playwright projects in Chromium and the plain scripts with Node, and fails on:
- a block that is not in MANIFEST, or a MANIFEST entry whose question has a different number of blocks;
- a failed Playwright test, a Playwright run that finds no tests, or a script that exits non-zero.
The page tests already run the 12 TS/JS tasks (FM20) and the SQL answers, so those are skipped here.
Run from anywhere: python3 tools/example_check.py [topic file]  (needs yarn install and the Chromium browser installed)
"""
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TOPIC = ROOT / "topics" / "13-live-coding.md"
OUT = ROOT / ".example-check"


def skip(reason):
    return ("skip", reason)


FRAGMENT = skip("a fragment without imports; the full solution below runs")
FM20 = skip("runs in the page tests (FM20)")
MANIFEST = {
    "## Setup used by the Playwright tasks": ["playwright.config.ts", "tests/support/shop.ts"],
    "q1013": [FRAGMENT, "tests/q1013.spec.ts"],
    "q1014": ["tests/q1014.spec.ts"],
    "q1015": ["tests/q1015-slot.spec.ts", skip("the broken file the task asks to explain; it fails on purpose"),
              "tests/q1015.spec.ts"],
    "q1016": ["tests/q1016-slot.spec.ts", "tests/q1016.spec.ts"],
    "q1017": [FRAGMENT, "tests/q1017.spec.ts"],
    "q1018": [skip("uses the live demo.playwright.dev site"), skip("uses the live demo.playwright.dev site")],
    **{f"q{n}": [FM20] for n in range(1019, 1030)},
    "q1035": ["node/q1035.ts"],
    "q1036": ["node/q1036.ts"],
    "q1037": ["node/q1037.ts"],
    "q1038": ["node/q1038.ts"],
    "q1040": ["tests/q1040.spec.ts"],
    "q1041": ["tests/q1041.spec.ts"],
    "q1042": ["tests/q1042.spec.ts"],
    "q1043": ["tests/pom/raw.spec.ts", "tests/pom/shop-page.ts", "tests/pom/fixtures.ts", "tests/pom/shop.spec.ts"],
    "q1044": ["tests/q1044.spec.ts"],
    "q1045": ["tests/q1045.spec.ts"],
    "q1046": [skip("the flaky version the task asks to fix; it fails on purpose, but not every run"),
              "tests/q1046.spec.ts"],
    "q1047": ["tests/q1047.spec.ts"],
    "q1048": ["tests/q1048-let.spec.ts", "tests/q1048-fixtures.spec.ts"],
    "q1049": ["tests/q1049.spec.ts"],
    "q1050": ["playwright.auth.config.ts", "auth/app-mock.ts", "auth/auth.setup.ts", "auth/signed-in.spec.ts"],
    "q1051": ["node/q1051.ts"],
    "q1052": ["node/q1052.ts"],
    "q1062": [FM20],
    "q1070": ["node/q1070.ts"],
    "## Home tasks: API with Playwright": ["tests/support/api.ts"],
    "q1053": ["tests/q1053.spec.ts"],
    "q1054": ["tests/q1054.spec.ts"],
    "q1055": ["tests/q1055.spec.ts"],
    "q1056": ["tests/q1056.spec.ts"],
    "q1057": ["tests/q1057.spec.ts"],
}
BLOCK = re.compile(r"^```ts[^\n]*\n(.*?)^```\s*$", re.M | re.S)


def units(text, block=BLOCK):
    """(key, code blocks matched by `block` outside a Starter) for each section intro and each question, in file
    order."""
    res = []
    for sec in re.split(r"^(?=## )", text, flags=re.M):
        head, _, _rest = sec.partition("\n")
        parts = re.split(r"^(?=### )", sec, flags=re.M)
        if head.startswith("## "):
            res.append((head.strip(), block.findall(parts[0])))
        for q in parts[1:]:
            m = re.search(r"\bid: (q\d{4})", q)
            if not m:
                continue
            starter = re.search(r"^\*\*Starter:\*\*.*?(?=^\*\*(?:In the slot|Say|Full process):\*\*)", q, re.M | re.S)
            if starter:
                q = q[:starter.start()] + q[starter.end():]
            res.append((m.group(1), block.findall(q)))
    return [(k, b) for k, b in res if b]


def plan(text, manifest=MANIFEST):
    """Returns ({path: code}, problems)."""
    files, problems, seen = {}, [], set()
    for key, blocks in units(text):
        seen.add(key)
        entries = manifest.get(key)
        if entries is None:
            problems.append(f"{key}: {len(blocks)} ts block(s) not in MANIFEST; give each a file or a skip reason")
            continue
        if len(entries) != len(blocks):
            problems.append(f"{key}: {len(blocks)} ts block(s), MANIFEST lists {len(entries)}")
            continue
        for entry, code in zip(entries, blocks):
            if isinstance(entry, str):
                files[entry] = code
    problems += [f"{key}: in MANIFEST but has no ts block in the file" for key in manifest if key not in seen]
    return files, problems


def run(cmd, label):
    print(f"== {label}", flush=True)
    return subprocess.run(cmd, cwd=OUT).returncode == 0


def main(topic=TOPIC):
    files, problems = plan(Path(topic).read_text(encoding="utf-8"))
    for p in problems:
        print(f"example_check: {p}")
    if problems:
        return 1
    shutil.rmtree(OUT, ignore_errors=True)
    for rel, code in files.items():
        path = OUT / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(code, encoding="utf-8")
    pw = str(ROOT / "node_modules" / ".bin" / "playwright")
    failed = [label for label, ok in [
        *[(f"node {rel}", run(["node", rel], f"node {rel}")) for rel in sorted(files) if rel.startswith("node/")],
        ("playwright.config.ts", run([pw, "test", "-c", "playwright.config.ts", "--reporter=line"], "Playwright tasks")),
        ("playwright.auth.config.ts", run([pw, "test", "-c", "playwright.auth.config.ts", "--reporter=line"],
                                          "storage state task (q1050)")),
    ] if not ok]
    for label in failed:
        print(f"example_check: {label} failed")
    print("example_check: OK" if not failed else f"example_check: {len(failed)} failed")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main(*sys.argv[1:2]))
