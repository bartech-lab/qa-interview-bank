#!/usr/bin/env python3
"""Type-checks the code examples of topics 01 to 10, so an answer that uses a removed or renamed API fails CI.

It is a type check, not a run (tools/example_check.py runs the examples of topics/13-live-coding.md). Each ```ts or
```tsx block outside a Starter that has an `import` or a `declare global` line goes into .example-check-types/
(git-ignored, inside the repository so the files find its packages). TypeScript then checks them all in strict mode.
Blocks without imports are fragments and are not checked.

Accepted, because the package is not installed or the file is another block's:
- TS2307 (cannot find module); such a block is reported as partly checked;
- TS7006 and TS7031 (implicit any) in a block with a TS2307, since they come from the missing types.
A block in EXPECTED must still fail, so the list stays honest. Any other error fails the check.
Run from anywhere: python3 tools/types_check.py  (needs npm ci)
"""
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from example_check import units  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
TOPICS = sorted(p for p in (ROOT / "topics").glob("*.md") if p.name[:2] <= "10")
OUT = ROOT / ".example-check-types"
BLOCK = re.compile(r"^```(tsx|ts)\b[^\n]*\n(.*?)^```\s*$", re.M | re.S)
CHECKED = re.compile(r"^(import |declare global)", re.M)
CASCADE = {"TS7006", "TS7031"}
EXPECTED = {
    "01-playwright:q0088:0": "the buggy page object the task asks to fix; its field initializer reads `page` too early",
    "01-playwright:q0088:1": "the same buggy page object in the Full process",
    "09-mobile:q0871:0": "Detox test; Detox globals come from its Jest setup, which is not installed",
}
TSCONFIG = {
    "compilerOptions": {
        "target": "ES2024", "module": "ESNext", "moduleResolution": "Bundler", "lib": ["ES2024", "DOM"],
        "types": ["node"], "jsx": "react-jsx", "strict": True, "noEmit": True, "skipLibCheck": True,
    },
    "include": ["**/*.ts", "**/*.tsx"],
}
ERROR = re.compile(r"^(.+?)\(\d+,\d+\): error (TS\d+): (.*)$")


def blocks(path):
    """{key: (lang, code)} for the checked blocks of one topic file."""
    res = {}
    for unit, found in units(path.read_text(encoding="utf-8"), BLOCK):
        for n, (lang, code) in enumerate(found):
            if CHECKED.search(code):
                res[f"{path.stem}:{unit.lstrip('# ')}:{n}"] = (lang, code)
    return res


def judge(keys, errors, expected=EXPECTED):
    """Returns (problems, partly checked keys). errors: [(key, code, message)]."""
    by_key = {}
    for key, code, msg in errors:
        by_key.setdefault(key, []).append((code, msg))
    problems = [f"{k}: in EXPECTED but not a checked block" for k in expected if k not in keys]
    partly = set()
    for key in keys:
        errs = by_key.get(key, [])
        if key in expected:
            if not errs:
                problems.append(f"{key}: in EXPECTED but has no type error now; remove it from EXPECTED")
            continue
        codes = {c for c, _ in errs}
        if "TS2307" in codes:
            partly.add(key)
        allowed = {"TS2307"} | (CASCADE if "TS2307" in codes else set())
        problems += [f"{key}: {c} {m}" for c, m in errs if c not in allowed]
    return problems, partly


def main():
    all_blocks = {}
    for topic in TOPICS:
        all_blocks.update(blocks(topic))
    shutil.rmtree(OUT, ignore_errors=True)
    OUT.mkdir()
    names = {}
    for key, (lang, code) in all_blocks.items():
        name = re.sub(r"[^\w.-]", "_", key) + "." + lang
        names[name] = key
        (OUT / name).write_text(code, encoding="utf-8")
    (OUT / "tsconfig.json").write_text(json.dumps(TSCONFIG, indent=2), encoding="utf-8")
    proc = subprocess.run([str(ROOT / "node_modules" / ".bin" / "tsc"), "-p", ".", "--pretty", "false"],
                          cwd=OUT, capture_output=True, text=True)
    errors, other = [], []
    for line in proc.stdout.splitlines():
        m = ERROR.match(line)
        if m and m.group(1) in names:
            errors.append((names[m.group(1)], m.group(2), m.group(3)))
        elif line.strip() and not line.startswith(" "):
            other.append(line)
    problems, partly = judge(set(all_blocks), errors)
    problems += [f"tsc: {line}" for line in other]
    for p in problems:
        print(f"types_check: {p}")
    full = len(all_blocks) - len(partly) - len(EXPECTED)
    print(f"types_check: {len(all_blocks)} blocks: {full} fully checked, {len(partly)} partly checked "
          f"(a package or file not installed here), {len(EXPECTED)} expected to fail")
    print("types_check: OK" if not problems else f"types_check: {len(problems)} problem(s)")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
