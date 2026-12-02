#!/usr/bin/env python3
"""Type-checks the code examples of topics 01 to 10, so an answer that uses a removed or renamed API fails CI.

It is a type check, not a run (tools/example_check.py runs the examples of topics/13-live-coding.md). Each ```ts or
```tsx block outside a Starter goes into .example-check-types/ (git-ignored, inside the repository so the files find
its packages), one folder per answer, so a block can import another block of the same answer (see PATHS and
EXTRA_FILES). TypeScript then checks them all in strict mode.
- A block with an `import` or a `declare global` line is checked as it is.
- A fragment (no import) gets PRELUDE in front: the Playwright imports and the fixtures `page`, `context`, `request`,
  `browser` and `testInfo`, then the earlier fragments of its answer and its DECLARE entry. A fragment with a `...`
  line stands for elided code and is not checked.

Accepted, because the package, file or name lives outside the block; such a block is reported as partly checked:
- TS2307 (cannot find module);
- in a fragment, TS2304 and TS2552 (cannot find name), for a name an earlier block of the answer defines;
- TS7006 and TS7031 (implicit any) next to one of those, since they come from the missing types.
An error on a line whose comment names it (`// error TS2322: ...`) is the example's point and is accepted. TypeScript
itself checks `// @ts-expect-error`. A block in EXPECTED must still fail, so the list stays honest. Any other error
fails the check.
Run from anywhere: python3 tools/types_check.py
(needs npm ci, and npm ci --ignore-scripts --prefix tools/example-types)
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
# Inside tools/example-types, so the files find the extra packages there (its own package.json, for the libraries
# the examples import besides Playwright) and then the repository's own packages one level further up.
OUT = ROOT / "tools" / "example-types" / ".check"
BLOCK = re.compile(r"^```(tsx|ts)\b[^\n]*\n(.*?)^```\s*$", re.M | re.S)
COMPLETE = re.compile(r"^(import |declare global)", re.M)
ELIDED = re.compile(r"^\s*\.\.\.\s*$", re.M)
PRELUDE = (
    "import { test, expect, type Page, type BrowserContext, type Browser, type APIRequestContext, type TestInfo }"
    " from '@playwright/test';\n"
    "declare const page: Page, context: BrowserContext, browser: Browser, request: APIRequestContext,"
    " testInfo: TestInfo;\n"
)
MISSING_MODULE = {"TS2307"}
MISSING_NAME = {"TS2304", "TS2552"}
CASCADE = {"TS7006", "TS7031"}
EXPECTED = {
    "01-playwright:q0088:0": "the buggy page object the task asks to fix; its field initializer reads `page` too early",
    "01-playwright:q0088:1": "the same buggy page object in the Full process",
    "06-framework-and-flaky:q0636:0": "uses the custom fixture signUpPage, defined in a file the answer does not show",
    "06-framework-and-flaky:q0638:1": "uses the custom fixture order, defined in a file the answer does not show",
}
# Each answer's blocks go into one folder, so a block can import another block of the same answer. A block whose first
# line names its file (`// pages/login.page.ts`) gets that path; PATHS names the others that another block imports.
NAMED = re.compile(r"^// ([\w./-]+\.tsx?)\b")
PATHS = {
    "01-playwright:q0086:3": "tests/settings.spec.ts",
    "01-playwright:q0088:2": "login-page.ts",
    "01-playwright:q0170:0": "fixtures/index.ts",
    "02-typescript-javascript:q0259:0": "price.ts",
    "02-typescript-javascript:q0264:0": "app.ts",
}
# Files an answer imports but does not show. A "block:" value copies a block of another answer; any other value is a
# stand-in that declares only what the answer uses.
PW = "import type { Page, APIRequestContext } from '@playwright/test';\n"
EXTRA_FILES = {
    "01-playwright:q0041": {
        "fixtures/pages.ts": "import { test as base, expect } from '@playwright/test';\n"
                             "export const test = base.extend<{ cartPage: object }>({ cartPage: async ({}, use) => use({}) });\n"
                             "export { expect };\n",
        "fixtures/api.ts": "import { test as base, expect } from '@playwright/test';\n"
                           "export const test = base.extend<{ apiUser: string }>({ apiUser: async ({}, use) => use('') });\n"
                           "export { expect };\n",
    },
    "01-playwright:q0170": {"pages/login.page.ts": PW + "export class LoginPage { constructor(readonly page: Page) {} }\n"},
    "02-typescript-javascript:q0276": {"Counter.tsx": "block:02-typescript-javascript:q0268:0"},
    "04-sql-databases:q0456": {"db.ts": "export declare function queryOrders(email: string): Promise<{ status: string }[]>;\n"},
    "06-framework-and-flaky:q0618": {"env.ts": "export declare const env: { baseURL: string };\n"},
    "06-framework-and-flaky:q0621": {
        "pages/checkout.page.ts": PW + "export class CheckoutPage { constructor(readonly page: Page) {} }\n"},
    "06-framework-and-flaky:q0629": {
        "fixtures.ts": "import { test as base } from '@playwright/test';\nimport { LoginPage } from './pages/login.page';\n"
                       "export const test = base.extend<{ loginPage: LoginPage }>({\n"
                       "  loginPage: async ({ page }, use) => use(new LoginPage(page)),\n});\n"
                       "export { expect } from '@playwright/test';\n"},
}
# Names a fragment uses but no block of its answer defines: stand-in declarations.
DECLARE = {
    "03-api:q0319:0": "declare const id: string;\n",
    "08-ai-testing-and-tools:q0809:0": "declare const testCase: { id: string; input: string; minPassRate: number };\n"
                                       "declare function callModel(input: string): Promise<string>;\n"
                                       "declare function checkReply(reply: string): string[];\n",
}
# Answers whose test runner declares globals (Jest's describe, Detox's device) are checked in their own run, so those
# globals cannot hide a missing import in another answer.
OWN_TYPES = {"09-mobile:q0871": ["node", "jest", "detox/globals"]}
TSCONFIG = {
    "compilerOptions": {
        "target": "ES2024", "module": "ESNext", "moduleResolution": "Bundler", "lib": ["ES2024", "DOM"],
        "types": ["node"], "jsx": "react-jsx", "strict": True, "noEmit": True, "skipLibCheck": True,
        "allowImportingTsExtensions": True,
    },
    "include": ["**/*.ts", "**/*.tsx"],
    "exclude": [re.sub(r"[^\w.-]", "_", answer) for answer in OWN_TYPES],
}
ERROR = re.compile(r"^(.+?)\((\d+),\d+\): error (TS\d+): (.*)$")


def blocks(path):
    """{key: (lang, code, is_fragment)} for the checked blocks of one topic file."""
    res = {}
    for unit, found in units(path.read_text(encoding="utf-8"), BLOCK):
        for n, (lang, code) in enumerate(found):
            fragment = not COMPLETE.search(code)
            if not (fragment and ELIDED.search(code)):
                res[f"{path.stem}:{unit.lstrip('# ')}:{n}"] = (lang, code, fragment)
    return res


def layout(all_blocks, paths=PATHS, extra=EXTRA_FILES):
    """{relative path: (block key, or None for a stand-in, text)}: one folder per answer."""
    res, earlier = {}, {}  # earlier: {answer: [fragment code]}
    for key, (lang, code, fragment) in all_blocks.items():
        folder = re.sub(r"[^\w.-]", "_", key.rsplit(":", 1)[0])
        named = NAMED.match(code)
        rel = paths.get(key) or (named.group(1) if named else "")
        if not rel or f"{folder}/{rel}" in res:
            rel = f"b{key.rsplit(':', 1)[1]}.{lang}"
        answer = key.rsplit(":", 1)[0]
        if fragment:
            # A fragment sees the earlier fragments of its answer (an interface in block 0, used in block 1).
            context = DECLARE.get(key, "") + "".join(earlier.get(answer, []))
            earlier.setdefault(answer, []).append(code)
        res[f"{folder}/{rel}"] = (key, (PRELUDE + context if fragment else "") + code)
    for answer, files in extra.items():
        folder = re.sub(r"[^\w.-]", "_", answer)
        for rel, text in files.items():
            if text.startswith("block:"):
                text = all_blocks[text[len("block:"):]][1]
            res[f"{folder}/{rel}"] = (None, text)
    return res


def judge(keys, errors, fragments=frozenset(), expected=EXPECTED):
    """Returns (problems, partly checked keys). errors: [(key, code, message)]."""
    by_key = {}
    for key, code, msg in errors:
        by_key.setdefault(key, []).append((code, msg))
    problems = [f"{k}: in EXPECTED but not a checked block" for k in expected if k not in keys]
    partly = set()
    for key in sorted(keys):
        errs = by_key.get(key, [])
        if key in expected:
            if not errs:
                problems.append(f"{key}: in EXPECTED but has no type error now; remove it from EXPECTED")
            continue
        missing = MISSING_MODULE | (MISSING_NAME if key in fragments else set())
        codes = {c for c, _ in errs}
        if codes & missing:
            partly.add(key)
        allowed = missing | (CASCADE if codes & missing else set())
        problems += [f"{key}: {c} {m}" for c, m in errs if c not in allowed]
    return problems, partly


def main():
    all_blocks = {}
    for topic in TOPICS:
        all_blocks.update(blocks(topic))
    shutil.rmtree(OUT, ignore_errors=True)
    OUT.mkdir()
    files = {}
    for rel, (key, text) in layout(all_blocks).items():
        files[rel] = (key or f"stand-in {rel}", text.splitlines())
        (OUT / rel).parent.mkdir(parents=True, exist_ok=True)
        (OUT / rel).write_text(text, encoding="utf-8")
    (OUT / "tsconfig.json").write_text(json.dumps(TSCONFIG, indent=2), encoding="utf-8")
    projects = ["."]
    for answer, types in OWN_TYPES.items():
        folder = re.sub(r"[^\w.-]", "_", answer)
        (OUT / folder / "tsconfig.json").write_text(json.dumps(
            {"extends": "../tsconfig.json", "compilerOptions": {"types": types},
             "include": ["**/*.ts", "**/*.tsx"], "exclude": []}))
        projects.append(folder)
    output = "".join(subprocess.run([str(ROOT / "node_modules" / ".bin" / "tsc"), "-p", p, "--pretty", "false"],
                                    cwd=OUT, capture_output=True, text=True).stdout for p in projects)
    errors, other = [], []
    for line in output.splitlines():
        m = ERROR.match(line)
        if m and m.group(1) in files:
            key, lines = files[m.group(1)]
            if f"error {m.group(3)}" not in lines[int(m.group(2)) - 1]:
                errors.append((key, m.group(3), m.group(4)))
        elif line.strip() and not line.startswith(" "):
            other.append(line)
    fragments = {k for k, (_, _, frag) in all_blocks.items() if frag}
    problems, partly = judge(set(all_blocks), errors, fragments)
    problems += [f"tsc: {line}" for line in other]
    problems += [f"{key}: {c} {m}" for key, c, m in errors if key.startswith("stand-in ")]
    for p in problems:
        print(f"types_check: {p}")
    full = len(all_blocks) - len(partly) - len(EXPECTED)
    print(f"types_check: {len(all_blocks)} blocks ({len(fragments)} fragments): {full} fully checked, {len(partly)} "
          f"partly checked (a package, file or name from outside the block), {len(EXPECTED)} expected to fail")
    print("types_check: OK" if not problems else f"types_check: {len(problems)} problem(s)")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
