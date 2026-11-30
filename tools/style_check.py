#!/usr/bin/env python3
"""Fails on a look value outside the page's scales (docs/phase9-spec.md).

Checked: src/style.css, src/js/*.js, src/index.html, src/manifest.webmanifest, src/icon.svg.
Not checked: src/locators/pages/ (a frozen copy of another project's pages) and vendor/.
A new size, gap or corner goes into the scales below and the token block first.
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FONT_SIZES = {"12": 12, "13": 13, "14": 14, "16": 16, "18": 18, "21": 21, "24": 24, "30": 30, "36": 36, "46": 46,
              "card": 27}  # card: the index card question, set on 36 px ruled lines
SPACES = [2, 4, 6, 8, 10, 12, 14, 16, 20, 24, 28, 32, 40, 48, 56, 64, 72, 80, 120]
RADII = {"2": "2px", "4": "4px", "6": "6px", "pill": "99px"}
TOKEN_BLOCKS = (":root", ":root[data-theme=dark]")
# rule 14: the first selector of a rule that may draw a box (a border and a background); a new box uses .panel or .callout
BOX_PARTS = {".panel", ".callout", ".btn", ".chip", ".tip", "input:not([type=checkbox], [type=file])"}
BOX_ONE_OFFS = {
    "header": "the sticky page header",
    ".iconbtn": "the theme button",
    ".stack::before": "the stack behind the index card",
    ".icard": "the index card",
    "#side": "the Learn side panel",
    ".side-head": "the Learn side panel's sticky head",
    ".editor textarea": "the code field shown until the editor loads",
    ".editor .cm-editor": "the code editor's dark look",
    ".editor .cm-gutters": "the code editor's line numbers",
    ".out": "the output box",
    ".rate": "the fixed rating row",
    "#loc-frame": "the drill's frozen page frame",
    ".map-btn": "the question map button",
}

HEX = re.compile(r"#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b")
COLOR_FN = re.compile(r"\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(")
LENGTH = re.compile(r"(?<![\w-])-?(?:\d+\.?\d*|\.\d+)(?:px|em|rem|pt|ch|vh|vw)\b")
VAR = re.compile(r"var\((--[\w-]+)")
NAMED = set("""aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood
cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen
darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray
darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia
gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender
lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink
lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta
maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise
mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid
palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red
rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow
springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen""".split())
COLOR_PROPS = re.compile(r"^(color|background(-color|-image)?|border(-(top|right|bottom|left|inline|block)(-(start|end))?)?(-color)?"
                         r"|outline(-color)?|box-shadow|text-shadow|fill|stroke|caret-color|text-decoration(-color)?|column-rule(-color)?|accent-color)$")
SPACE_PROPS = re.compile(r"^(padding|margin)(-(top|right|bottom|left|inline|block)(-(start|end))?)?$|^(row-|column-)?gap$")
RADIUS_PROPS = re.compile(r"^border(-(top|bottom|start|end)-(left|right|start|end))?-radius$")


def declarations(css):
    """Every declaration as (selector, property, value, line). Comments and @font-face are skipped; @media is entered."""
    css = re.sub(r"/\*.*?\*/", lambda m: re.sub(r"[^\n]", " ", m.group()), css, flags=re.S)
    out, stack, buf, line, start, quote = [], [], "", 1, 1, ""
    for ch in css:
        if ch == "\n":
            line += 1
        if quote:
            buf += ch
            quote = "" if ch == quote else quote
            continue
        if ch in "\"'":
            quote = ch
        if ch == "{":
            stack.append(" ".join(buf.split()))
            buf = ""
        elif ch in ";}":
            if stack and not stack[-1].startswith("@") and ":" in buf:
                prop, value = buf.split(":", 1)
                out.append((stack[-1], prop.strip().lower(), " ".join(value.replace("!important", "").split()), start))
            buf = ""
            if ch == "}" and stack:
                stack.pop()
        else:
            if not buf.strip():
                start = line
            buf += ch
    return out


def parts(value):
    """A value split on spaces outside brackets."""
    out, depth, cur = [], 0, ""
    for ch in value:
        depth += ch == "("
        depth -= ch == ")"
        if ch == " " and depth == 0:
            out.append(cur)
            cur = ""
        else:
            cur += ch
    return [p for p in out + [cur] if p]


def tokens(css):
    """The two token blocks as dicts: (light, dark)."""
    found = {name: {} for name in TOKEN_BLOCKS}
    for selector, prop, value, _ in declarations(css):
        if selector in found and prop.startswith("--"):
            found[selector][prop] = value
    return found[TOKEN_BLOCKS[0]], found[TOKEN_BLOCKS[1]]


def has_color(value):
    return bool(HEX.search(value) or COLOR_FN.search(value))


def space_ok(part):
    if part in ("0", "auto", "inherit") or re.fullmatch(r"var\(--sp-\d+\)", part):
        return True
    return bool(re.match(r"(calc|max|min|clamp|env)\(", part)) and not LENGTH.search(part)


def font_size_problem(selector, size):
    if size == "inherit" or re.fullmatch(r"var\(--fs-[\w-]+\)", size):
        return ""
    if size.endswith("em") and not size.endswith("rem") and all(re.search(r"(^|[\s>+~])code$", s.strip()) for s in selector.split(",")):
        return ""
    return f"font size {size} is not a --fs- token"


def check_css(css):
    """Problems in a stylesheet, as 'line N: selector { prop:value }: why'."""
    light, dark = tokens(css)
    problems = []
    say = lambda line, sel, prop, value, why: problems.append(f"line {line}: {sel} {{ {prop}:{value} }}: {why}")
    for name, want in FONT_SIZES.items():
        if light.get(f"--fs-{name}") != f"{want}px":
            problems.append(f"token --fs-{name} must be {want}px")
    for n in SPACES:
        if light.get(f"--sp-{n}") != f"{n}px":
            problems.append(f"token --sp-{n} must be {n}px")
    for name, want in RADII.items():
        if light.get(f"--r-{name}") != want:
            problems.append(f"token --r-{name} must be {want}")
    for name in light:
        kind = re.match(r"--(fs|sp|r)-(.+)$", name)
        scale = {"fs": FONT_SIZES, "sp": {str(n) for n in SPACES}, "r": RADII}
        if kind and kind.group(2) not in scale[kind.group(1)]:
            problems.append(f"token {name} is not in the scale in tools/style_check.py")
    for name, value in light.items():
        if has_color(value) and name not in dark:
            problems.append(f"colour token {name} has no Dark value")
    for name in dark:
        if name not in light:
            problems.append(f"token {name} is defined for Dark only")
    for selector, prop, value, line in declarations(css):
        for name in VAR.findall(value):
            if name not in light:
                say(line, selector, prop, value, f"{name} is not defined in the token block")
        if selector in TOKEN_BLOCKS and prop.startswith("--"):
            continue  # a token's own value; any other declaration in the block is checked like the rest
        if has_color(value):
            say(line, selector, prop, value, "colour written out, use a token")
        for why in declaration_problems(selector, prop, value):
            say(line, selector, prop, value, why)
    problems += box_problems(css)
    return problems


def box_problems(css):
    """Rule 14. A rule's declarations come one after another, so they are grouped by runs of the same selector."""
    runs = []
    for selector, prop, value, line in declarations(css):
        if not runs or runs[-1][0] != selector:
            runs.append((selector, line, []))
        runs[-1][2].append((prop, value))
    problems = []
    for selector, line, decls in runs:
        border = any(re.fullmatch(r"border(-(top|right|bottom|left))?", p) and v not in ("0", "none") for p, v in decls)
        background = any(p in ("background", "background-color") and v not in ("none", "transparent") for p, v in decls)
        first = parts_of_selector(selector)[0]
        if border and background and first not in BOX_PARTS and first not in BOX_ONE_OFFS:
            problems.append(f"line {line}: {selector}: a box (border and background) outside a shared part; use .panel or .callout,"
                            " or add it to BOX_ONE_OFFS in tools/style_check.py with its reason")
    return problems


def parts_of_selector(selector):
    """A selector list split on commas outside brackets."""
    out, depth, cur = [], 0, ""
    for ch in selector:
        depth += ch in "(["
        depth -= ch in ")]"
        if ch == "," and depth == 0:
            out.append(cur.strip())
            cur = ""
        else:
            cur += ch
    return out + [cur.strip()]


def declaration_problems(selector, prop, value):
    """Rules 2, 3 and 4 and a colour name, for one declaration (rule 1's written-out colour is checked by the caller)."""
    whys = []
    if COLOR_PROPS.match(prop) and any(word in NAMED for word in re.findall(r"[a-z]+", re.sub(r"var\([^)]*\)", "", value.lower()))):
        whys.append("colour name, use a token")
    if prop == "font-size":
        whys.append(font_size_problem(selector, value))
    if prop == "font" and value != "inherit":
        size = next((p.split("/")[0] for p in parts(value) if re.match(r"(var\(--fs-|[\d.]+(px|em|rem|pt|%))", p.split("/")[0])), None)
        whys.append(font_size_problem(selector, size) if size else "no font size found")
    if RADIUS_PROPS.match(prop):
        whys += [f"radius {part} is not a --r- token" for part in parts(value.replace("/", " "))
                 if part not in ("0", "50%", "inherit") and not re.fullmatch(r"var\(--r-[\w-]+\)", part)]
    if SPACE_PROPS.match(prop):
        whys += [f"spacing {part} is not a --sp- token" for part in parts(value) if not space_ok(part)]
    return [w for w in whys if w]


def check_script(name, text, css):
    """Problems in a script or the HTML shell: inline looks and colours belong in the stylesheet."""
    light, _ = tokens(css)
    problems = []
    for n, row in enumerate(text.split("\n"), 1):
        for style in re.findall(r"""style=(?:\\?["'])([^"'\\]*)""", row):
            props = [d.split(":")[0].strip() for d in style.split(";") if d.strip()]
            if any(p != "width" for p in props):
                problems.append(f"{name}:{n}: inline style \"{style}\": only a width may be set inline, use a class")
        for prop in re.findall(r"\.style\.(\w+)", row):
            if prop != "width":
                problems.append(f"{name}:{n}: .style.{prop}: only a width may be set from a script, use a class")
        if re.search(r"\.style\s*=|cssText|\.style\.setProperty", row):
            problems.append(f"{name}:{n}: a style is written from a script, use a class")
        if has_color(row):
            problems.append(f"{name}:{n}: colour written out, read a token")
        for token in re.findall(r"""\bv\(\s*['"](--[\w-]+)['"]""", row):
            if token not in light:
                problems.append(f"{name}:{n}: {token} is not defined in the token block")
        for width in re.findall(r"matchMedia\(\s*['\"]\(max-width:\s*(\d+px)\)", row):
            if not re.search(rf"@media\s*\(max-width:\s*{width}\)", css):
                problems.append(f"{name}:{n}: breakpoint {width} is not one of the stylesheet's")
    # rule 13: a stylesheet written as text; ${v('--x')} reads a token, any other ${...} is not a scale value
    for block in re.finditer(r"<style>(.*?)</style>", text, re.S):
        css_text = re.sub(r"""\$\{\s*v\(\s*['"](--[\w-]+)['"]\s*\)\s*\}""", r"var(\1)", block.group(1))
        css_text = re.sub(r"\$\{[^{}]*\}", "?", css_text)
        before = text.count("\n", 0, block.start(1))
        for selector, prop, value, line in declarations(css_text):
            for why in declaration_problems(selector, prop, value):
                problems.append(f"{name}:{before + line}: <style> {selector} {{ {prop}:{value} }}: {why}")
    return problems


def check_assets(manifest, icon, css):
    """The manifest and the icon cannot read tokens, so their colours must equal a Light token."""
    light, _ = tokens(css)
    values = {v.lower() for v in light.values()}
    problems = []
    data = json.loads(manifest)
    for key in ("theme_color", "background_color"):
        if str(data.get(key, "")).lower() not in values:
            problems.append(f"manifest {key} {data.get(key)} equals no Light token")
    for colour in sorted(set(HEX.findall(icon))):
        if colour.lower() not in values:
            problems.append(f"icon colour {colour} equals no Light token")
    return problems


def main():
    src = ROOT / "src"
    css = (src / "style.css").read_text(encoding="utf-8")
    problems = [f"src/style.css {p}" for p in check_css(css)]
    for path in sorted(src.glob("js/*.js")) + [src / "index.html"]:
        problems += check_script(str(path.relative_to(ROOT)), path.read_text(encoding="utf-8"), css)
    problems += check_assets((src / "manifest.webmanifest").read_text(encoding="utf-8"), (src / "icon.svg").read_text(encoding="utf-8"), css)
    if problems:
        print("\n".join(problems), file=sys.stderr)
        print(f"style check: {len(problems)} problems (docs/phase9-spec.md)", file=sys.stderr)
        return 1
    print("style check OK")
    return 0


if __name__ == "__main__":
    sys.exit(main())
