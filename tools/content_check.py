#!/usr/bin/env python3
"""Content checks for topics/*.md (idea 10, docs/phase6-spec.md section 8).

Fails (exit 1, naming file, line and id) when:
- a question has no "Topic: <topic> | <tier> | id: qNNNN" line, or no **Say:** part;
- two question titles are equal after lowercasing and keeping only letters, digits and spaces;
- a **Source:** part holds a link that does not start with http:// or https://;
- the Verified line (docs/phase11-spec.md, section 6) is not the question's last line, does not match its format, names a date
  that does not exist or lies more than a day ahead, names a tool not in src/tool-versions.json or a version above the table's entry;
- a question has no Verified line (gate 4 is met, so every topic file is a reviewed file);
- a key-points block (docs/phase18-spec.md) that is not right before the Verified line or does not match its format, has fewer
  than 2 or more than 6 points or a term under 3 characters, or holds a point its own answer does not contain or its title does.
Prints how many questions lack Trap, Full process, Follow-ups, Source and the Verified line, as information only.

Usage: python3 tools/content_check.py [file.md ...]   (default: every topics/*.md)
Dead links are checked by tools/link_check.py in the weekly Links workflow, not here: that needs the network.
"""
import datetime
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build  # noqa: E402  (the Verified line's parser and the tool table are the build's own)

ROOT = Path(__file__).resolve().parent.parent
TOPIC = re.compile(r"^Topic: (\S+) \| (Core|Standard|Niche) \| id: (q\d{4})$", re.M)
OPTIONAL = ("Trap", "Full process", "Follow-ups", "Source")
# A link in a Source part: a Markdown link target, a bare URL, or a bare domain-like word such as www.example.com.
LINK = re.compile(r"\]\(([^)\s]+)\)|(?<![\w/(.:-])((?:[a-z][a-z0-9+.-]*://|www\.)[^\s)>,]+|[a-z0-9-]+(?:\.[a-z0-9-]+)+/[^\s)>,]*)", re.I)


def norm(title: str) -> str:
    return " ".join(re.sub(r"[^\w\s]|_", " ", title.lower()).split())


def questions(path: Path):
    """(line number, title, body) for each ### question in the file. A "# " line inside a code block (a shell or YAML comment)
    is code, not a heading: it neither ends the question nor drops its later lines (its Verified line among them)."""
    lines, out, cur, fence = path.read_text(encoding="utf-8").splitlines(), [], None, False
    for n, line in enumerate(lines, 1):
        if line.lstrip().startswith("```"):
            fence = not fence
        if fence or line.lstrip().startswith("```"):
            if cur:
                cur[2].append(line)
        elif line.startswith("### "):
            cur = [n, line[4:].strip(), []]
            out.append(cur)
        elif line.startswith("## ") or line.startswith("# "):
            cur = None
        elif cur:
            cur[2].append(line)
    return [(n, t, "\n".join(b)) for n, t, b in out]


def source_part(body: str) -> str:
    m = re.search(r"^\*\*Source:\*\*(.*?)(?=^\*\*[A-Z][\w -]*:\*\*|\Z)", body, re.M | re.S)
    return m.group(1) if m else ""


def version_parts(v: str) -> list[int]:
    return [int(x) for x in v.split(".")]


def verified_problems(body: str, tools: dict) -> list[str]:
    """What is wrong with the question's Verified line (docs/phase11-spec.md, section 6), or [] when it is fine."""
    text, line = build.split_verified(body.rstrip())
    if re.search(r"^Verified:", text, re.M):
        return ["a Verified line that is not the question's last line"]
    if line is None:
        return ["no Verified line"]
    v = build.parse_verified(line)
    if not v:
        return [f"Verified line does not match 'Verified: YYYY-MM-DD[, <Tool> <version>...]': {line}"]
    out = []
    try:
        # One day of room: GitHub's clock is UTC, and east of it the new day has already begun.
        if datetime.date.fromisoformat(v["date"]) > datetime.date.today() + datetime.timedelta(days=1):
            out.append(f"Verified date {v['date']} lies more than a day ahead")
    except ValueError:
        out.append(f"Verified date {v['date']} does not exist")
    for t in v["tools"]:
        want = tools.get(t["name"])
        if want is None:
            out.append(f"Verified names {t['name']!r}, which src/tool-versions.json does not know")
        elif version_parts(t["version"])[:len(version_parts(want))] > version_parts(want):
            out.append(f"Verified names {t['name']} {t['version']}, above {want} in src/tool-versions.json: raise the table")
    return out


def key_point_problems(title: str, body: str) -> list[str]:
    """What is wrong with the question's key-points block (docs/phase18-spec.md, rules 1 to 5), or [] when it is fine or absent."""
    text, _ = build.split_verified(body.rstrip())
    text, lines = build.split_key_points(text)
    if re.search(r"^\*\*Key points:\*\*", text, re.M):
        return ["a key-points block that is not right before the Verified line (or the question's end)"]
    if lines is None:
        return []
    points = build.parse_key_points(lines)
    if points is None:
        return ["a key-points line that does not match '- <text> {term | term}'"]
    out = [] if 2 <= len(points) <= 6 else [f"{len(points)} key points; a block has 2 to 6"]
    answer, head = build.words(build.answer_text(text)), build.words(title)
    for p in points:
        out += [f"key point {p['text']!r}: term {t!r} is shorter than 3 characters" for t in p["terms"] if len("".join(build.words(t))) < 3]
        if not any(build.term_found(t, answer) for t in p["terms"]):
            out.append(f"key point {p['text']!r} is not found in its own answer")
        if any(build.term_found(t, head) for t in p["terms"]):
            out.append(f"key point {p['text']!r} is found in the title")
    out += [f"key point {p['text']!r}: term {t!r} is found in term {u!r} of key point {o['text']!r}"
            for p in points for o in points if o is not p for t in p["terms"] for u in o["terms"] if build.term_found(t, u)]
    return out


def main(argv: list[str]) -> int:
    files = [Path(a) for a in argv] or sorted((ROOT / "topics").glob("*.md"))
    problems, titles, missing, total, unverified, tools = [], {}, {k: 0 for k in OPTIONAL}, 0, 0, build.tool_versions()
    for f in files:
        name = f.resolve().relative_to(ROOT) if f.resolve().is_relative_to(ROOT) else f
        for line, title, body in questions(f):
            total += 1
            m = TOPIC.search(body)
            qid = m.group(3) if m else "no id"
            where = f"{name}:{line} {qid}"
            if not m:
                problems.append(f"{where}: no 'Topic: <topic> | <tier> | id: qNNNN' line under: {title}")
            if not re.search(r"^\*\*Say:\*\*", body, re.M):
                problems.append(f"{where}: no **Say:** part")
            key = norm(title)
            if key in titles:
                problems.append(f"{where}: same title as {titles[key]}: {title}")
            else:
                titles[key] = where
            for link in (a or b for a, b in LINK.findall(source_part(body))):
                if not re.match(r"https?://", link):
                    problems.append(f"{where}: Source link does not start with http:// or https://: {link}")
            problems += [f"{where}: {p}" for p in verified_problems(body, tools)]
            problems += [f"{where}: {p}" for p in key_point_problems(title, body)]
            unverified += not build.VERIFIED.search(body.rstrip())
            for k in OPTIONAL:
                if not re.search(rf"^\*\*{re.escape(k)}:\*\*", body, re.M):
                    missing[k] += 1
    print(f"content_check: {total} questions; without " + ", ".join(f"{k}: {n}" for k, n in missing.items()) + f", Verified: {unverified} (information only)")
    if problems:
        print(*problems, sep="\n", file=sys.stderr)
        print(f"content_check: {len(problems)} problem(s)", file=sys.stderr)
        return 1
    print("content_check: OK")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
