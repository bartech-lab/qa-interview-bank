"""Phase 9, "The check": tools/style_check.py (docs/phase9-spec.md, failure modes 75 to 83). Written from the spec only.

Every case takes the real src/style.css, adds or edits one thing, and compares the problem list with the list of the
real file alone (which FM75 requires to be empty). Run from the repository root:
python3 -m unittest tests.tools.test_style_check -v
"""
import contextlib
import io
import json
import re
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))
import style_check  # noqa: E402

CSS = (ROOT / "src" / "style.css").read_text(encoding="utf-8")
# FM75 requires this to be empty. Cases compare with it, so a half-migrated stylesheet still shows what each case adds.
BASE = style_check.check_css(CSS)
MANIFEST = (ROOT / "src" / "manifest.webmanifest").read_text(encoding="utf-8")
ICON = (ROOT / "src" / "icon.svg").read_text(encoding="utf-8")


def mentions(problems, *needles):
    return any(n in p for p in problems for n in needles)


def added(problems):
    """The problems a case adds to those of the real stylesheet alone."""
    return [p for p in problems if p not in BASE]


class CssCases(unittest.TestCase):
    def reported(self, extra, needles, label):
        problems = added(style_check.check_css(CSS + "\n" + extra + "\n"))
        self.assertTrue(problems, f"{label}: nothing reported for {extra!r}")
        self.assertTrue(mentions(problems, *needles), f"{label}: no problem names {needles}: {problems}")

    def clean(self, extra, label):
        problems = style_check.check_css(CSS + "\n" + extra + "\n")
        self.assertEqual(problems, BASE, f"{label}: reported for {extra!r}")

    def test_fm75_real_stylesheet_is_clean(self):
        self.assertEqual(style_check.check_css(CSS), [])

    def test_fm76_colour_written_out(self):
        cases = [
            ("3-digit hex", ".zz76a { color:#abc; }", [".zz76a", "#abc"]),
            ("6-digit hex", ".zz76b { background:#a1b2c3; }", [".zz76b", "#a1b2c3"]),
            ("rgba", ".zz76c { background:rgba(1,2,3,.5); }", [".zz76c", "rgba"]),
            ("hsl", ".zz76d { color:hsl(10,20%,30%); }", [".zz76d", "hsl"]),
            ("colour name in color", ".zz76e { color:white; }", [".zz76e", "white"]),
            ("hex in box-shadow", ".zz76f { box-shadow:0 0 0 1px #abcdef; }", [".zz76f", "#abcdef"]),
            ("hex in @media", "@media (max-width:600px) { .zz76g { color:#fedcba; } }", [".zz76g", "#fedcba"]),
            ("hex with !important", ".zz76h { color:#123 !important; }", [".zz76h", "#123"]),
        ]
        for label, extra, needles in cases:
            with self.subTest(label):
                self.reported(extra, needles, label)

    def test_fm76_allowed_colours(self):
        cases = [
            ("var token", ".zz76i { color:var(--acc); }"),
            ("currentColor", ".zz76j { border-color:currentColor; }"),
            ("transparent", ".zz76k { background:transparent; }"),
            ("color-mix of tokens", ".zz76l { background:color-mix(in srgb, var(--acc) 13%, transparent); }"),
        ]
        for label, extra in cases:
            with self.subTest(label):
                self.clean(extra, label)

    def test_fm77_font_size(self):
        bad = [
            ("15px", ".zz77a { font-size:15px; }", [".zz77a", "15px"]),
            ("undefined token", ".zz77b { font-size:var(--fs-15); }", [".zz77b", "--fs-15"]),
            ("font shorthand with px", ".zz77c { font:600 15px/1.2 var(--serif); }", [".zz77c", "15px"]),
            ("em on .note", ".note { font-size:.9em; }", [".note", ".9em"]),
        ]
        for label, extra, needles in bad:
            with self.subTest("reported: " + label):
                self.reported(extra, needles, label)
        good = [
            ("token", ".zz77e { font-size:var(--fs-14); }"),
            ("font shorthand with token", ".zz77f { font:600 var(--fs-30)/1.2 var(--serif); }"),
            ("font:inherit", ".zz77g { font:inherit; }"),
            ("em on a code selector", ".qlink code { font-size:.88em; }"),
        ]
        for label, extra in good:
            with self.subTest("clean: " + label):
                self.clean(extra, label)

    def test_fm78_border_radius(self):
        bad = [
            ("5px", ".zz78a { border-radius:5px; }", [".zz78a", "5px"]),
            ("per-corner 5px", ".zz78b { border-radius:0 5px 5px 0; }", [".zz78b", "5px"]),
        ]
        for label, extra, needles in bad:
            with self.subTest("reported: " + label):
                self.reported(extra, needles, label)
        good = [
            ("token", ".zz78c { border-radius:var(--r-4); }"),
            ("zero", ".zz78d { border-radius:0; }"),
            ("50%", ".zz78e { border-radius:50%; }"),
            ("per-corner tokens", ".zz78f { border-radius:0 var(--r-4) var(--r-4) 0; }"),
        ]
        for label, extra in good:
            with self.subTest("clean: " + label):
                self.clean(extra, label)

    def test_fm79_spacing(self):
        bad = [
            ("padding 9px 18px", ".zz79a { padding:9px 18px; }", [".zz79a", "9px"]),
            ("margin-top 15px", ".zz79b { margin-top:15px; }", [".zz79b", "15px"]),
            ("gap 5px", ".zz79c { gap:5px; }", [".zz79c", "5px"]),
            ("calc with a length", ".zz79d { padding:calc(14px + env(safe-area-inset-bottom)); }", [".zz79d", "14px"]),
        ]
        for label, extra, needles in bad:
            with self.subTest("reported: " + label):
                self.reported(extra, needles, label)
        good = [
            ("two tokens", ".zz79e { padding:var(--sp-8) var(--sp-16); }"),
            ("0 auto", ".zz79f { margin:0 auto; }"),
            ("gap token", ".zz79g { gap:var(--sp-6); }"),
            ("calc of a token and env", ".zz79h { padding:calc(var(--sp-14) + env(safe-area-inset-bottom)); }"),
            ("width", ".zz79i { width:310px; }"),
            ("top", ".zz79j { top:26px; }"),
            ("line-height", ".zz79k { line-height:36px; }"),
            ("border", ".zz79l { border:1px solid var(--line); }"),
        ]
        for label, extra in good:
            with self.subTest("clean: " + label):
                self.clean(extra, label)

    def test_fm80_token_block(self):
        def edited(css, pattern, repl):
            new, n = re.subn(pattern, repl, css, count=1)
            self.assertEqual(n, 1, f"the edit {pattern!r} did not apply, so the case would pass vacuously")
            self.assertNotEqual(new, css)
            return new

        root = r":root\s*\{"
        dark = r":root\[data-theme=\"?dark\"?\]\s*\{"
        add_light = lambda c: edited(c, root, lambda m: m.group(0) + "--zz:#123456;")
        add_dark = lambda c, v="#654321": edited(c, dark, lambda m: m.group(0) + f"--zz:{v};")
        cases = [
            ("lacks --fs-16", lambda c: edited(c, r"--fs-16\s*:\s*16px\s*;", ""), ["--fs-16"]),
            ("--sp-8 has another value", lambda c: edited(c, r"--sp-8\s*:\s*8px", "--sp-8:9px"), ["--sp-8"]),
            ("adds --fs-15", lambda c: edited(c, r"(--fs-14\s*:\s*14px\s*;)", r"\1--fs-15:15px;"), ["--fs-15"]),
            ("colour token in Light only", add_light, ["--zz"]),
            ("colour token in Dark only", lambda c: add_dark(c, "#123456"), ["--zz"]),
            ("ordinary declaration inside the token block", lambda c: edited(c, root, lambda m: m.group(0) + "color:#123456;font-size:15px;"), ["#123456", "15px"]),
        ]
        for label, edit, needles in cases:
            with self.subTest("reported: " + label):
                problems = added(style_check.check_css(edit(CSS)))
                self.assertTrue(problems, label)
                self.assertTrue(mentions(problems, *needles), f"{label}: {problems}")
        with self.subTest("clean: colour token in both themes"):
            both = add_dark(add_light(CSS))
            self.assertEqual(style_check.check_css(both), BASE)

    def test_fm109_box_outside_a_shared_part(self):
        look = "border:1px solid var(--line); background:var(--card);"
        bad = [
            ("border and background on a new class", f".note-box {{ {look} }}"),
            ("left accent border and background", ".note-box { border-left:3px solid var(--acc); background:var(--acc-soft); }"),
            ("inside @media", f"@media (max-width:560px) {{ .note-box {{ {look} }} }}"),
        ]
        for label, extra in bad:
            with self.subTest("reported: " + label):
                self.reported(extra, [".note-box"], label)
        good = [
            ("shared part .panel", f".panel {{ {look} }}"),
            ("border:0", ".note-box { border:0; background:var(--card); }"),
            ("border:none", ".note-box { border:none; background:var(--card); }"),
            ("transparent background", ".note-box { border:1px solid var(--line); background:transparent; }"),
            ("border-color only", ".note-box { border-color:var(--line); background:var(--card); }"),
            ("named one-off .out", f".out {{ {look} }}"),
        ]
        for label, extra in good:
            with self.subTest("clean: " + label):
                self.clean(extra, label)


class ScriptCases(unittest.TestCase):
    def reported(self, text, needles, label):
        problems = style_check.check_script("zz.js", text, CSS)
        self.assertTrue(problems, f"{label}: nothing reported for {text!r}")
        # The spec fixes no message wording; a script problem must at least name the script and the line.
        self.assertTrue(mentions(problems, "zz.js:1"), f"{label}: no problem names zz.js:1: {problems}")

    def clean(self, text, label):
        self.assertEqual(style_check.check_script("zz.js", text, CSS), [], label)

    def test_fm81_inline_styles(self):
        bad = [
            ("style margin:0", '<div style="margin:0"></div>', ["margin"]),
            ("style display:flex;gap:10px", '<div style="display:flex;gap:10px"></div>', ["display", "gap"]),
            (".style.color", "el.style.color = 'red';", ["color"]),
            (".style.cssText", "el.style.cssText = 'a:b';", ["cssText"]),
            ("style.setProperty", "el.style.setProperty('a', 'b');", ["setProperty"]),
        ]
        for label, text, needles in bad:
            with self.subTest("reported: " + label):
                self.reported(text, needles, label)
        good = [
            ("style width", 'h = `<div style="width:${w}"></div>`;'),
            (".style.width", "el.style.width = w + '%';"),
        ]
        for label, text in good:
            with self.subTest("clean: " + label):
                self.clean(text, label)

    def test_fm81_colours_tokens_breakpoints(self):
        bad = [
            ("hex", "const c = '#abcdef';", ["#abcdef"]),
            ("rgba", "const c = 'rgba(1,2,3,.5)';", ["rgba"]),
            ("undefined token", "const c = v('--nope');", ["--nope"]),
            ("unused breakpoint", "const m = matchMedia('(max-width:861px)');", ["861"]),
        ]
        for label, text, needles in bad:
            with self.subTest("reported: " + label):
                self.reported(text, needles, label)
        good = [
            ("defined token", "const c = v('--acc');"),
            ("breakpoint the stylesheet uses", "const m = matchMedia('(max-width:860px)');"),
        ]
        for label, text in good:
            with self.subTest("clean: " + label):
                self.assertIn("max-width:860px", CSS.replace(" ", ""), "the stylesheet no longer uses 860px; adjust the case")
                self.clean(text, label)


    def test_fm108_stylesheet_written_in_a_script(self):
        bad = [
            ("font-size 15px", "const head = `<style>[data-qa-match] { font-size:15px; }</style>`;", ["15px"]),
            ("border-radius 5px", "const head = `<style>[data-qa-match] { border-radius:5px; }</style>`;", ["5px"]),
            ("padding 9px", "const head = `<style>[data-qa-match] { padding:9px; }</style>`;", ["9px"]),
            ("padding with ${gap}", "const head = `<style>[data-qa-match] { padding:${gap}px; }</style>`;", ["gap"]),
            ("colour name", "const head = `<style>[data-qa-match] { color:red; }</style>`;", ["red"]),
        ]
        for label, text, needles in bad:
            with self.subTest("reported: " + label):
                self.reported(text, needles, label)
        with self.subTest("reported: declaration on a later line of a multi-line <style>"):
            text = "const head = `<style>\n  [data-qa-match] {\n    font-size:15px;\n  }\n</style>`;"
            problems = style_check.check_script("zz.js", text, CSS)
            self.assertTrue(problems, f"nothing reported for {text!r}")
            self.assertTrue(mentions(problems, "zz.js:3"), f"no problem names zz.js:3: {problems}")
            self.assertFalse(mentions(problems, "zz.js:1:"), f"a problem names the <style> line, not the declaration: {problems}")
        good = [
            ("font-size token", "const head = `<style>[data-qa-match] { font-size:${v('--fs-14')}; }</style>`;"),
            ("border-radius token", "const head = `<style>[data-qa-match] { border-radius:${v('--r-4')}; }</style>`;"),
            ("margin 0 auto", "const head = `<style>[data-qa-match] { margin:0 auto; }</style>`;"),
            ("outline with a token", "const head = `<style>[data-qa-match] { outline:3px solid ${v('--match')}; }</style>`;"),
            ("whole stylesheet as one ${...}", "const head = `<style>${css}</style>`;"),
        ]
        for label, text in good:
            with self.subTest("clean: " + label):
                self.clean(text, label)


class AssetCases(unittest.TestCase):
    def test_fm82_real_assets_pass(self):
        self.assertEqual(style_check.check_assets(MANIFEST, ICON, CSS), [])

    def test_fm82_manifest_theme_color(self):
        data = json.loads(MANIFEST)
        data["theme_color"] = "#123456"
        problems = style_check.check_assets(json.dumps(data), ICON, CSS)
        self.assertTrue(problems)
        self.assertTrue(mentions(problems, "#123456", "theme_color"), problems)

    def test_fm82_icon_fill(self):
        self.assertIn("</svg>", ICON)
        icon = ICON.replace("</svg>", '<rect width="1" height="1" fill="#123456"/></svg>')
        self.assertNotEqual(icon, ICON)
        problems = style_check.check_assets(MANIFEST, icon, CSS)
        self.assertTrue(problems)
        self.assertTrue(mentions(problems, "#123456"), problems)


class MainCases(unittest.TestCase):
    def run_main(self):
        out, err = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            code = style_check.main()
        return code, out.getvalue(), err.getvalue()

    def test_fm75_main_exits_0_on_the_repository(self):
        code, out, err = self.run_main()
        self.assertEqual((code, err), (0, ""), out + err)
        self.assertIn("style check OK", out + err)

    def test_fm83_frozen_pages_are_not_checked(self):
        frozen = (ROOT / "src" / "locators" / "pages" / "style.css").read_text(encoding="utf-8")
        self.assertRegex(frozen, r"#[0-9a-fA-F]{3,8}\b")
        code, out, err = self.run_main()
        self.assertEqual(code, 0, out + err)


if __name__ == "__main__":
    unittest.main()
