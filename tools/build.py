#!/usr/bin/env python3
"""Build dist/index.html (one offline file) and dist/qa-interview-bank.zip from topics/*.md and the page sources in src/:
src/index.html (the shell), src/style.css with the fonts in src/fonts as data: URIs, and src/js/*.js in the order of SCRIPTS. The scripts share one
classic <script> tag, so every top-level name stays global, as the inline onclick handlers need.
The question data and the third-party parts in vendor/ (made by tools/vendor.mjs) go in gzip-compressed and base64-encoded, in
<script type="application/x-gzip-base64" id="pack-NAME"> tags; the page unpacks each on first use (docs/phase3-spec.md).
Code blocks that can run on their own get "run" added to their fence (idea 39); SQL tasks get their section's seed tables.

Usage: python3 tools/build.py
Exit 1 when a question has no id, an id repeats, a question has no Topic line, a SQL task has no seed or not exactly one
```sql answer block, src/casebook.json links an unknown question or case, src/locators/tasks.json does not match the frozen
pages, or dist/index.html is larger than BUDGET bytes (the size budget in docs/feasibility.md).
"""
from __future__ import annotations  # Python 3.9, the oldest the README names, does not know "str | None"

import base64
import gzip
import hashlib
import json
import re
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TOPICS, DIST = ROOT / "topics", ROOT / "dist"
SRC = ROOT / "src"
SCRIPTS = ("pack", "data", "markdown", "answer", "editor", "run", "sql", "review", "backup", "cards", "locators", "navigation", "home", "learn", "quiz",
           "setup", "mock", "rehearsal", "timed", "search", "share", "sheet", "offline", "start")
VENDOR = ROOT / "vendor"
PACKS = {"codemirror": "codemirror.js", "sucrase": "sucrase.js", "sqljs": "sql-wasm.js", "sqlwasm": "sql-wasm.wasm", "pwi": "playwright-injected.js"}
LOCATORS = SRC / "locators"  # frozen e2e-casebook pages and the trainer's tasks (docs/phase4-spec.md)
CASEBOOK = SRC / "casebook.json"  # links from questions to e2e-casebook cases (idea 51)
KEYWORDS = SRC / "topic-keywords.json"  # keyword patterns per topic slug, for the job-ad paste (idea 59)
TOOL_VERSIONS = SRC / "tool-versions.json"  # per tool, the version the bank checks against now (docs/phase11-spec.md, section 2)
OFFLINE = ("sw.js", "manifest.webmanifest", "icon.svg", "icon-192.png", "icon-512.png", "apple-touch-icon.png")  # served beside the page on Pages only (docs/phase6-spec.md, section 6)
REPO_URL = "https://github.com/bartech-lab/qa-interview-bank"
BUDGET = 4_500_000  # bytes for dist/index.html, docs/feasibility.md
FONT = re.compile(r"url\(fonts/([\w.-]+\.woff2)\)")
TOPIC = re.compile(r"^Topic: (\S+) \| (Core|Standard|Niche) \| id: (q\d{4})$", re.M)
FENCE = re.compile(r"^([ \t]*)```(\w+)([^\n]*)\n(.*?)^[ \t]*```", re.M | re.S)
# The Verified line (idea 7, docs/phase11-spec.md, section 1): the question's last line. Its items are ", <Tool> <version>".
VERIFIED = re.compile(r"(?:\A|\n)Verified: ([^\n]*)\Z")
VERIFIED_ITEMS = re.compile(r"(\d{4}-\d{2}-\d{2})((?:, [A-Za-z][\w.+-]*(?: [A-Za-z][\w.+-]*)* \d+(?:\.\d+){0,2})*)")
STARTER = re.compile(r"^\*\*Starter:\*\*.*?(?=^\*\*[A-Z][\w -]*:\*\*|\Z)", re.M | re.S)
TS_IMPORT_OK = re.compile(r"""^import .* from '(node:assert|node:assert/strict|node:test)';$""")
# Names that mean the block needs a browser, Playwright, the network or Node APIs; "re.test(" or "homepage." do not count.
TS_BLOCKERS = re.compile(r"(?<![\w.$])(page\.|test\(|expect\(|fetch\(|process\.|require\(|declare )")
# Blocks that pass the rule below but cannot run in the page, as (question id, n-th code block of the question): reason.
NOT_RUNNABLE: dict[tuple[str, int], str] = {
    ("q0191", 1): "uses an enum, which Node's type stripping refuses, so its output cannot be checked against Node",
    ("q0217", 1): "shows a ReferenceError on purpose",
    ("q0418", 1): "PostgreSQL: generate_series is not in the page's SQLite",
    ("q0453", 2): "PostgreSQL: serial, timestamptz and a PL/pgSQL trigger",
}


def parse_verified(text: str):
    """The part after "Verified: " as {"date", "tools": [{"name", "version"}]}, or None when it does not match the format."""
    m = VERIFIED_ITEMS.fullmatch(text)
    if not m:
        return None
    tools = [item.rsplit(" ", 1) for item in m.group(2).split(", ")[1:]]
    return {"date": m.group(1), "tools": [{"name": name, "version": version} for name, version in tools]}


def split_verified(body: str) -> tuple[str, str | None]:
    """The question's Markdown without its Verified line, and the text after "Verified: " (None without the line)."""
    m = VERIFIED.search(body)
    return (body[:m.start()].rstrip(), m.group(1)) if m else (body, None)


# The key-points block (ideas 78 and 103, docs/phase18-spec.md): right before the Verified line, one "- <text> {term | term}" per line.
KEY_POINTS = re.compile(r"(?:\A|\n)\*\*Key points:\*\*\n((?:- [^\n]*\n?)+)\Z")
KEY_POINT = re.compile(r"- ([^{}]+?) \{([^{}]+)\}")


def split_key_points(text: str) -> tuple[str, str | None]:
    """The question's Markdown without its key-points block, and the block's "- " lines (None without the block)."""
    m = KEY_POINTS.search(text)
    return (text[:m.start()].rstrip(), m.group(1).rstrip()) if m else (text, None)


def parse_key_points(lines: str):
    """The block's lines as [{"text", "terms"}], or None when a line does not match "- <text> {term | term}"."""
    out = []
    for line in lines.split("\n"):
        m = KEY_POINT.fullmatch(line)
        if not m:
            return None
        out.append({"text": m.group(1), "terms": [t.strip() for t in m.group(2).split("|")]})
    return out


def words(text: str) -> list[str]:
    """Normalised text as words: lower case, every character that is not a letter or a digit is a space."""
    return re.sub(r"[\W_]+", " ", text.lower()).split()


def term_found(term: str, text: str | list[str]) -> bool:
    """A term starts a word of the text and its words follow in order; its last word is a prefix. A term of several words is
    also found written together at a word start: `set up` in "setup" (docs/phase18-spec.md)."""
    t, w = words(term), words(text) if isinstance(text, str) else text
    if not t:
        return False
    n, joined = len(t), "".join(t)
    return any(w[i:i + n - 1] == t[:-1] and w[i + n - 1].startswith(t[-1]) for i in range(len(w) - n + 1)) \
        or (n > 1 and any(x.startswith(joined) for x in w))


def answer_text(md: str) -> str:
    """A question's Markdown below its Topic line (the build's md already lacks the key points and the Verified line)."""
    return TOPIC.sub("", md, count=1)


def tool_versions() -> dict:
    return json.loads(TOOL_VERSIONS.read_text(encoding="utf-8"))


def runnable(lang: str, code: str, seeded: bool) -> bool:
    """Idea 39: can this code block run on its own in the page? (docs/phase3-spec.md, Run buttons on answer blocks)"""
    if lang == "ts":
        imports = [l for l in code.splitlines() if l.startswith("import ")]
        return (("console.log" in code or "assert" in code) and all(TS_IMPORT_OK.match(l) for l in imports)
                and not TS_BLOCKERS.search(code))
    if lang == "sql":
        return seeded or "CREATE TABLE" in code.upper()
    return False


def mark_runnable(q: dict) -> None:
    """Outside the Starter (the starter is the editor's text): add "play" to the fence of each ts block (idea 46, the Playground link)
    and "run" to the fence of each runnable block."""
    body, starter = q["body"], STARTER.search(q["body"])
    skip = range(starter.start(), starter.end()) if starter else range(0)
    n = 0
    def fence(m):
        nonlocal n
        n += 1
        lang, info = m.group(2), m.group(3)
        if m.start() in skip:
            return m.group(0)
        words = ["play"] if lang == "ts" and "play" not in info.split() else []
        if not ("run" in info.split() or (q["id"], n) in NOT_RUNNABLE or not runnable(lang, m.group(4), "seed" in q)):
            words.append("run" + (f" seed={q['id']}" if lang == "sql" and "seed" in q else ""))  # seed: the page runs it on this question's seed
        if not words:
            return m.group(0)
        return f"{m.group(1)}```{lang}{info} {' '.join(words)}\n{m.group(4)}{m.group(0)[m.end(4) - m.start():]}"
    q["body"] = FENCE.sub(fence, body)


def questions(topics: Path = TOPICS) -> tuple[list, list]:
    """Every question in topics/*.md. Each keeps its Markdown as written in "md"; "body" gets the build's run marks."""
    qs, problems, ids = [], [], {}
    for f in sorted(topics.glob("*.md")):
        text = f.read_text(encoding="utf-8")
        title, section, seed = text.splitlines()[0].lstrip("# "), "", None
        for chunk in re.split(r"(?m)^(?=#{2,3} )", text):
            head, _, body = chunk.partition("\n")
            if head.startswith("## "):
                section = head[3:].strip()
                # The section's seed: its intro's sql block that fills tables (the SQL whiteboard tasks share one).
                seed = next((m.group(4).strip() for m in FENCE.finditer(body) if m.group(2) == "sql" and "INSERT" in m.group(4).upper()), None)
            elif head.startswith("### "):
                q = head[4:].strip()
                m = TOPIC.search(body)
                if not m:
                    problems.append(f"{f.name}: no 'Topic: <topic> | <tier> | id: qNNNN' line under: {q}")
                    continue
                if m.group(3) in ids:
                    problems.append(f"{f.name}: id {m.group(3)} repeats ({ids[m.group(3)]})")
                ids[m.group(3)] = f.name
                text, line = split_verified(body.strip())
                verified = parse_verified(line) if line is not None else None
                text, kp_lines = split_key_points(text)
                key_points = parse_key_points(kp_lines) if kp_lines is not None else []
                if key_points is None:
                    problems.append(f"{f.name}: {m.group(3)} has a key-points line that does not match '- <text> {{term | term}}'")
                    key_points = []
                if line is not None and not verified:
                    problems.append(f"{f.name}: {m.group(3)} has a Verified line that does not match 'Verified: YYYY-MM-DD[, <Tool> <version>...]': {line}")
                item = {"id": m.group(3), "file": f.stem, "topic": title, "section": section, "q": q, "body": text, "md": text,
                        "slug": m.group(1), "tier": m.group(2), "verified": verified,
                        "keyPoints": key_points}
                starter = STARTER.search(item["body"])
                sql_task = bool(starter and re.search(r"^```sql\s*$", starter.group(0), re.M))
                if seed and (sql_task or "```sql" in body):
                    item["seed"] = seed
                if sql_task:
                    answers = len(re.findall(r"^```sql answer\b", item["body"], re.M))
                    if "seed" not in item:
                        problems.append(f"{f.name}: SQL task {m.group(3)} has no seed (a ```sql block with INSERT in its section intro)")
                    if answers != 1:
                        problems.append(f"{f.name}: SQL task {m.group(3)} needs exactly one ```sql answer block, has {answers}")
                mark_runnable(item)
                qs.append(item)
    return qs, problems


def data_version(qs: list, root: Path = ROOT) -> str:
    """The question set's label: commit date of the newest change to topics/, then a hash of ids, titles, bodies and Verified lines
    (docs/phase6-spec.md, Words used here; docs/phase11-spec.md, section 1). Without git history the date part is "local"."""
    h = hashlib.sha256(json.dumps(sorted((q["id"], q["q"], q["md"], q.get("verified")) + ((q["keyPoints"],) if q.get("keyPoints") else ()) for q in qs),
                                  ensure_ascii=False).encode()).hexdigest()[:12]
    try:
        day = subprocess.run(["git", "log", "-1", "--format=%cs", "--", "topics"], cwd=root, capture_output=True, text=True, check=True).stdout.strip()
    except (OSError, subprocess.CalledProcessError):
        day = ""
    return f"{day.replace('-', '.') if day else 'local'}+{h}"


def app_version(root: Path = ROOT):
    """The app version shown in the footer: the newest v-tag (vX.Y.Z) reachable from HEAD and how many commits came after it.
    None without git or without such a tag."""
    try:
        out = subprocess.run(["git", "describe", "--tags", "--long", "--match", "v[0-9]*"], cwd=root, capture_output=True, text=True, check=True).stdout.strip()
    except (OSError, subprocess.CalledProcessError):
        return None
    tag, ahead, _ = out.rsplit("-", 2)
    return {"tag": tag, "ahead": int(ahead)}


def questions_json(qs: list, version: str) -> str:
    """Idea 71: the questions as a reusable data file, bodies as written in topics/ (no run marks)."""
    rows = [{"id": q["id"], "title": q["q"], "topic": q["slug"], "tier": q["tier"], "file": q["file"], "section": q["section"], "body": q["md"],
             "verified": q.get("verified"), "keyPoints": q.get("keyPoints", [])}
            for q in sorted(qs, key=lambda q: q["id"])]
    return json.dumps({"dataVersion": version, "license": "CC BY-SA 4.0", "source": REPO_URL, "questions": rows}, ensure_ascii=False, indent=1) + "\n"


def keywords(qs: list) -> tuple[bytes, list]:
    """Idea 59: the keyword patterns, one entry per topic slug the questions use. Returns the packed part and the problems."""
    data, problems = json.loads(KEYWORDS.read_text(encoding="utf-8")), []
    used = {q["slug"] for q in qs}
    if missing := sorted(used - data.keys()):
        problems.append(f"src/topic-keywords.json: no entry for topic(s) {missing}")
    if extra := sorted(data.keys() - used):
        problems.append(f"src/topic-keywords.json: topic(s) {extra} are used by no question")
    for slug, t in data.items():
        for pat in t.get("patterns", []):
            try:
                re.compile(pat[3:] if pat.startswith("cs:") else pat)
            except re.error as e:
                problems.append(f"src/topic-keywords.json: {slug}: bad pattern {pat!r}: {e}")
    return json.dumps(data, ensure_ascii=False).encode(), problems


def link_casebook(qs: list) -> list:
    """Idea 51: each linked question gets its cases from src/casebook.json. Returns the problems found."""
    data, problems = json.loads(CASEBOOK.read_text(encoding="utf-8")), []
    by_id = {q["id"]: q for q in qs}
    for qid, numbers in data["links"].items():
        if qid not in by_id:
            problems.append(f"src/casebook.json: link from unknown question {qid}")
            continue
        missing = [n for n in numbers if str(n) not in data["cases"]]
        if missing or not numbers:
            problems.append(f"src/casebook.json: {qid} links case(s) {missing or numbers} missing from cases")
            continue
        by_id[qid]["cases"] = [{"n": n, **data["cases"][str(n)]} for n in numbers]
    return problems


def frozen() -> tuple[bytes, list]:
    """Idea 50: the frozen pages, their shared stylesheet and the tasks, as one JSON part. Returns it and the problems found."""
    meta, problems = json.loads((LOCATORS / "tasks.json").read_text(encoding="utf-8")), []
    files = {f.stem: f.read_text(encoding="utf-8") for f in sorted((LOCATORS / "pages").glob("*.html"))}
    ids = [p["id"] for p in meta["pages"]]
    if sorted(ids) != sorted(files):
        problems.append(f"src/locators: pages in tasks.json {sorted(ids)} differ from the files in pages/ {sorted(files)}")
    seen = set()
    for t in meta["tasks"]:
        if t["page"] not in ids:
            problems.append(f"src/locators/tasks.json: task {t['id']} is on unknown page {t['page']}")
        if t["id"] in seen:
            problems.append(f"src/locators/tasks.json: task id {t['id']} repeats")
        seen.add(t["id"])
    for p in meta["pages"]:
        if not any(t["page"] == p["id"] for t in meta["tasks"]):
            problems.append(f"src/locators/tasks.json: page {p['id']} has no task")
    for name, html in files.items():
        if html.count("</head>") != 1 or "<script" in html:
            problems.append(f"src/locators/pages/{name}.html: needs exactly one </head> and no script")
        loads = re.findall(r'\s(?:src|srcset|poster|data)="(?!data:)[^"]+"|<link\b|url\((?!["\']?data:)', html)
        if loads:
            problems.append(f"src/locators/pages/{name}.html: loads {loads[:3]}; the trainer's frame must load nothing (inline it as data:)")
    part = {"css": (LOCATORS / "pages" / "style.css").read_text(encoding="utf-8"), "html": files, "pages": meta["pages"], "tasks": meta["tasks"]}
    return json.dumps(part, ensure_ascii=False).encode(), problems


def page_source() -> str:
    """The page with style and scripts put in place; the question data goes in last, so data text is never searched."""
    on_disk = sorted(f.stem for f in (SRC / "js").glob("*.js"))
    if on_disk != sorted(SCRIPTS):
        raise SystemExit(f"src/js holds {on_disk}; list every file in SCRIPTS in tools/build.py, in load order")
    page = (SRC / "index.html").read_text(encoding="utf-8")
    if page.count("</body>") != 1:
        raise SystemExit("src/index.html must hold </body> exactly once")
    # Third-party licences: one comment at the end of the page (docs/feasibility.md, rule 5).
    licences = (SRC / "fonts" / "OFL.txt").read_text(encoding="utf-8") + "\n" + "=" * 72 + "\n\n" + (VENDOR / "LICENSES.txt").read_text(encoding="utf-8") \
        + "\n" + "=" * 72 + "\n\n" + (LOCATORS / "NOTICE.txt").read_text(encoding="utf-8")
    if "-->" in licences or "--!>" in licences:
        raise SystemExit('a licence text holds "-->", which ends the HTML comment early')
    page = page.replace("</body>", "<!--\n" + licences + "-->\n</body>")
    font = lambda m: "url(data:font/woff2;base64," + base64.b64encode((SRC / "fonts" / m.group(1)).read_bytes()).decode() + ")"
    parts = {"/*STYLE*/\n": FONT.sub(font, (SRC / "style.css").read_text(encoding="utf-8")),
             "/*SCRIPTS*/\n": "".join((SRC / "js" / f"{n}.js").read_text(encoding="utf-8") for n in SCRIPTS),
             "/*PACKS*/": "/*PACKS*/"}
    for mark, text in parts.items():
        if page.count(mark) != 1:
            raise SystemExit(f"src/index.html must hold {mark.strip()} exactly once")
        page = page.replace(mark, text)
    return page


def pack(name: str, data: bytes) -> str:
    """One part, gzip-compressed (mtime 0, so the build is reproducible) and base64-encoded, for unpack() in src/js/pack.js."""
    b64 = base64.b64encode(gzip.compress(data, compresslevel=9, mtime=0)).decode()
    return f'<script type="application/x-gzip-base64" id="pack-{name}">{b64}</script>'


def main() -> int:
    qs, problems = questions()
    problems += link_casebook(qs)
    frozen_part, more = frozen()
    problems += more
    kw_part, more = keywords(qs)
    problems += more
    if problems:
        print(*problems, sep="\n", file=sys.stderr)
        return 1
    version = data_version(qs)
    page_qs = [{k: v for k, v in q.items() if k not in ("md", "slug", "tier")} for q in qs]
    parts = {"data": json.dumps(page_qs, ensure_ascii=False).encode()} | {k: (VENDOR / f).read_bytes() for k, f in PACKS.items()} \
        | {"frozen": frozen_part, "keywords": kw_part}
    page = page_source().replace("/*DATA_VERSION*/", json.dumps(version)).replace("/*APP_VERSION*/", json.dumps(app_version())).replace("/*TOOL_VERSIONS*/", json.dumps(tool_versions())).replace("/*PACKS*/", "\n".join(pack(k, v) for k, v in parts.items()))
    shutil.rmtree(DIST, ignore_errors=True)
    DIST.mkdir()
    (DIST / "index.html").write_text(page, encoding="utf-8")
    (DIST / "questions.json").write_text(questions_json(qs, version), encoding="utf-8")
    for name in OFFLINE:
        if name.endswith(".png"):
            shutil.copyfile(SRC / name, DIST / name)
        else:
            (DIST / name).write_text((SRC / name).read_text(encoding="utf-8").replace("/*DATA_VERSION*/", json.dumps(version)), encoding="utf-8")
    size = (DIST / "index.html").stat().st_size
    if size > BUDGET:
        print(f"dist/index.html is {size:,} bytes, over the {BUDGET:,}-byte budget in docs/feasibility.md", file=sys.stderr)
        return 1
    with zipfile.ZipFile(DIST / "qa-interview-bank.zip", "w", zipfile.ZIP_DEFLATED) as z:
        z.write(DIST / "index.html", "qa-interview-bank/index.html")
        z.write(DIST / "questions.json", "qa-interview-bank/questions.json")
        for name in ("README.md", "LICENSE", "LICENSE-CONTENT.md"):
            z.write(ROOT / name, f"qa-interview-bank/{name}")
        for f in sorted(TOPICS.glob("*.md")):
            z.write(f, f"qa-interview-bank/topics/{f.name}")
    print(f"OK: {len(qs)} questions, data version {version} -> dist/index.html ({size:,} bytes, budget {BUDGET:,}), dist/questions.json and dist/qa-interview-bank.zip")
    return 0


if __name__ == "__main__":
    sys.exit(main())
