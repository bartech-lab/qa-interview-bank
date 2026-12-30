# Phase 9 spec: one look across the page

The contract for the tests and code of this session. Tests are written from this file, not from the code.

The page grew phase by phase, and each phase wrote its own sizes and boxes. This phase gives the page one set of colour tokens, one type scale, one spacing scale, one corner scale, and one shared rule for each repeated part. A check in CI fails when a new value is written outside them.

User decisions (2026-11-29):
- The type scale has 10 steps: 12, 13, 14, 16, 18, 21, 24, 30, 36 and 46 px. The index card question keeps 27 px, because it sits on 36 px ruled lines.
- Small visible shifts are accepted: 13.5 → 13; 15 → 16; 17 → 16 or 18; 17.5 → 18; 18.5 → 18; 19, 20, 22 → 21; 32 → 30.
- Every text field shows 16 px text, which also stops iPhone Safari zooming in on focus. Code-like fields show 13 px monospace.

Corrected from the request: the Copy prompt status line is a paragraph, not a button. Its serif font and the serif buttons inside an answer had one cause: controls took the font of the answer text around them. Rule 1 of "Fonts" fixes both.

Rules from earlier specs still apply (`docs/phase2-spec.md` to `docs/phase8-spec.md`): the page works by file://; two themes, Light and Dark, with `<html data-theme>`; no id or class starts with `ad-`; question ids never change. No class or id that an existing test selects is renamed.

## Words used here

- **Token**: a CSS custom property defined in the token block at the top of `src/style.css` (`:root`, and `:root[data-theme=dark]` for Dark values).
- **Scale**: the allowed values of one kind, each with a token.
- **Part**: a repeated piece of the page (button, chip, tag and so on) with one shared rule.
- **Written out**: a value given as a literal (`#fff`, `15px`) where a token belongs.

## Tokens and scales

| Kind | Tokens | Values |
|---|---|---|
| Font size | `--fs-12`, `--fs-13`, `--fs-14`, `--fs-16`, `--fs-18`, `--fs-21`, `--fs-24`, `--fs-30`, `--fs-36`, `--fs-46`, `--fs-card` | the number in px; `--fs-card` is 27px |
| Spacing | `--sp-2`, `--sp-4`, `--sp-6`, `--sp-8`, `--sp-10`, `--sp-12`, `--sp-14`, `--sp-16`, `--sp-20`, `--sp-24`, `--sp-28`, `--sp-32`, `--sp-40`, `--sp-48`, `--sp-56`, `--sp-64`, `--sp-72`, `--sp-80`, `--sp-120` | the number in px |
| Corner | `--r-2`, `--r-4`, `--r-6`, `--r-pill` | 2px, 4px, 6px, 99px |
| Colour | the tokens from earlier phases (`--bg`, `--fg`, `--muted`, `--card`, `--line`, `--soft`, `--track`, `--acc`, `--acc-soft`, `--on-acc`, `--ok`, `--ok-soft`, `--bad`, `--bad-soft`, `--warn`, `--warn-soft`, `--core`, `--std`, `--niche`, `--rule`, `--ruled`, `--code-bg`, `--code-fg`, `--shadow`, `--lift`) plus new ones: code colours `--code-kw`, `--code-str`, `--code-num`, `--code-com`, `--code-type`, `--code-prop`, `--code-punct`, `--code-gutter`, `--code-line`, `--code-sel`, `--code-active`; `--knob`, `--knob-shadow`, `--tip-shadow`; `--match`, `--match-soft` (the drill's match highlight); `--print-bg`, `--print-fg`, `--print-line` | every colour token has a Light and a Dark value |

Kept exactly, because other tests and files read them: `--bg` is `#e9edf2` in Light and `#12161c` in Dark; `--acc` is `#2f4f8f` in Light. Print stays black (`#000`) on white (`#fff`).

Sizes that no scale covers, on purpose: line heights, border and outline widths, and layout geometry (width, height, min and max sizes, grid tracks, offsets). The index card's ruled lines (36 px apart, red rule at 63 to 65 px) are geometry.

## Fonts

1. Every `button`, `input`, `select` and `textarea` shows the sans font (`Public Sans` first in its computed `font-family`), wherever it sits. Exceptions: the wordmark `.logo` (serif), and monospace fields (rule 3).
2. `.prompt-status`, `.casebook`, `.seed-note` and a verdict (`.verdict`, `.predict-verdict`) show the sans font. A follow-up question (`.fu .fq`) and its answer stay in the answer's serif.
3. Monospace at 13 px: `#loc-input`, `.share-link`, `.prompt-text`, `textarea.prediction`, the code editor (`.cm-editor`, and `.editor textarea` before the editor loads), `.out`, code blocks in answers (`.body pre`).
4. Every element that shows text has a computed font size on the scale (27 px only on `.icard-q`). Inline `code` inside text is the exception: it is sized in `em` of its text.

## The nine parts

Each part has one shared rule. "Members" lists what the rule's selector list names; new markup uses the class in the first column.

The rules of the section heading, question title, panel title, sub-heading, ruled top, panel and callout (and its tones) select only the part's class; the "Members" column names the elements that carry it. Every member of a section heading, question title, panel title, sub-heading, ruled top, panel or callout also carries that part's class in the markup (a `.trap` is written `class="trap callout warn"`), so code copied from any member shows the pattern. A callout carries its tone class: `warn`, `bad` or `plain`; the accent tone has none. The old class names stay because tests and other rules select them. Not carried: the button, chip, bar, tag, field, table and tooltip members. There the part's class already has rules of its own beyond the shared look (`.tag` colours, `.bar` width, `.chip.on`), or the member is reached by element (`input`, `table`).

| Part | Class | Members | Look (computed) |
|---|---|---|---|
| Section heading | `.sec-title` | `h2` in `#plan`, `.toc`, `#my-cards`, `#ready`, `#activity`; `h1` in `#shared` and `#sheet`; `h2` in `.setup` and `.summary` | serif, 600, 30 px, line height 1.2 |
| Question title | `.q-title` | `h2` in `.article` and in `.qcard` | serif, 600, 30 px (24 px on a screen up to 560 px wide) |
| Panel title | `.panel-title` | `.side-title`, `h2` in `.loc-panel` | serif, 600, 21 px |
| Sub-heading | `.sub-title` | `h3` in `.setup`, `h3` in `.loc-panel` | sans, 600, 16 px |
| Ruled top | `.ruled` | `.toc-list`, `.rq-list`, `.card-rows`, `.heatmap`, `#ready-intro`, the first paragraph of `#plan` | top border 2 px solid `--fg` |
| Button | `.btn` | every `.btn` | sans, 16 px, 500; 1 px border; corner 6 px; padding 8 px 16 px |
| Button, small | `.btn.small` | every `.btn.small`, and every `.btn` inside `.edbar` | 14 px; padding 6 px 14 px |
| Button, large | `.btn.large` | `#mix-start` | 18 px, 600; padding 12 px 24 px |
| Rating button | `.rate .btn` | the three rating buttons | 16 px, 600; padding 12 px 20 px |
| Chip | `.chip` | every `.chip` | 14 px; corner pill; padding 6 px 14 px; 1 px border |
| Chip, small | `.chip.small` | every link in `.sources` | 13 px; corner pill; padding 2 px 10 px; 1 px border |
| Bar | `.bar` | every `.bar`, and the header's `.meter` | background `--track`; 6 px high; `#plan-bar` 10 px; no corner |
| Tag | `.tag` | every `.tag`, every `.tier`, `#tab-review .badge` | 12 px, 600; corner pill |
| Field | `.field-box` | every `input` that is not a checkbox or a file input, every `select`, every `textarea`; not the code editor | 1 px border `--muted`; background `--card`; corner 6 px; padding 8 px 12 px; 16 px sans, or 13 px monospace for the fields of "Fonts" rule 3. A `select` is drawn by the page in every browser (`appearance:none`): its own arrow in the text colour, padding right 32 px, 39 px high; in high contrast (`forced-colors: active`) the browser draws the arrow |
| Panel | `.panel` | `.card`, `.loc-panel`, `.block` | background `--card`; 1 px border `--line`; corner 4 px |
| Callout | `.callout` | `.say`, `.trap`, `.backlog`, `.leech`, `.tx-ask`, `.rh-prompt-row`, `.mock-guide-box`, `.casebook`, `#save-error` | left border 3 px; other borders none; corners 0 4 px 4 px 0; padding 14 px 20 px; tone below |
| Table, lined | `.table` | every `table` outside `.out` and `.judge` (answers, cheat sheet, `.mock-times`, `#tx-topics`) | sans 14 px; cells: padding 8 px 10 px, bottom border 1 px `--line`, no side borders; `th` 600 on `--soft` |
| Table, grid | `.table.grid` | every `table` inside `.out` or `.judge` | monospace 13 px; cells: padding 4 px 8 px, 1 px `--line` border on all sides |
| Tooltip | `.tip` | `.info .tip`; the code editor's tooltip takes the same colours | background `--card`; 1 px border `--line`; corner 6 px; 14 px sans |

Callout tones: accent (`.say`, `.rh-prompt-row`, `.mock-guide-box`): left border `--acc`, background `--acc-soft`. Warning (`.trap`, `.backlog`, `.tx-ask`): `--warn`, `--warn-soft`. Bad (`.leech`, `#save-error`): `--bad`, `--bad-soft`. Plain (`.casebook`): `--muted`, `--soft`.

On a screen up to 560 px wide, two looks differ on purpose: a rating button is 14 px, so three fit side by side, and the cells of `#tx-topics` have 4 px side padding, so five columns fit.

One-offs that stay, each a single rule: the index card (`.icard`, `.stack`), the header tabs (`.seg`), the theme button (`.iconbtn`), the keycap (`.kbd`), the switch, the code editor, the output box (`.out`), a verdict (`.verdict`, `.predict-verdict`), the question map button (`.map-btn`), the heatmap cell, list rows that are buttons (`.topic`, `.card-company`, `.rq-row`, `.qlink`, `.loc-task`, `.back`). Their sizes, gaps and corners still come from the scales.

Also fixed here, found on the before pictures: in the job-ad result each topic's tick box sits beside the topic name again. The rule that put the matched words under the name pointed at a class that was renamed in phase 8, so the tick box drifted into a wide first column.

## The check: `tools/style_check.py`

`python3 tools/style_check.py` prints one line per problem to stderr and exits 1, or prints `style check OK` and exits 0. It runs in CI in every job beside `tools/content_check.py`, at the start of `yarn test`, and in `tools/pre-commit`.

Functions (each returns a list of problem strings, empty when clean):
- `check_css(css)`: `css` is the text of a whole stylesheet with its token block.
- `check_script(name, text, css)`: `text` is a script or the HTML shell; `name` is used in the messages.
- `check_assets(manifest, icon, css)`: the texts of `src/manifest.webmanifest` and `src/icon.svg`.

Rules of `check_css`. Each applies to every declaration except a token's own definition, also inside `@media`, with `!important`, and to an ordinary declaration written inside a token block (`:root { color:#123 }` is a problem):

1. No colour written out: no hex colour, no `rgb()`, `rgba()`, `hsl()`, `hsla()`, and no colour name (`white`, `red`) in a colour property. Allowed: `var(--token)`, `color-mix()` of tokens, `currentColor`, `transparent`, `inherit`, `none`.
2. `font-size`, and the size inside a `font:` shorthand, is a `var(--fs-…)` token or `inherit`. An `em` size is allowed only when every selector of the rule ends in `code`.
3. `border-radius` (and its per-corner forms): each value is a `var(--r-…)` token, `0` or `50%`.
4. `padding`, `margin`, `gap` and their per-side forms: each value is a `var(--sp-…)` token, `0` or `auto`. A `calc()`, `max()`, `min()`, `clamp()` or `env()` is allowed when no length is written out inside it.
5. Every `var(--x)` names a token that the token block defines.
6. The token block defines every token of the three scales with exactly the scale's value, and no `--fs-`, `--sp-` or `--r-` token outside the scales.
7. Every token whose Light value holds a colour has a Dark value; no token is defined for Dark only.

Rules of `check_script` (for `src/js/*.js` and `src/index.html`):

8. An inline `style="…"` may set only `width` (the bars' percentages). `.style.width = …` is allowed; any other `.style.` property, `cssText`, `.style = …` and `style.setProperty` are problems.
9. No colour written out (hex, `rgb()`, `hsl()`).
10. Every `v('--x')` (the drill reads tokens this way to colour the frozen page) names a defined token.
11. A `matchMedia('(max-width:Npx)')` breakpoint is one the stylesheet uses in `@media (max-width:Npx)`.
13. A stylesheet that a script writes as text, between `<style>` and `</style>` (the drill's highlight rule for the frozen page), follows rules 2, 3 and 4, and has no colour name in a colour property. A frozen page cannot read the app's tokens, so the script reads one: `${v('--r-4')}` counts as `var(--r-4)`. Any other `${…}` inside a checked value is a problem (`padding:${gap}px`). A whole stylesheet passed in as one `${…}` (the frozen page's own CSS, the drill's colour tokens) is not checked; its colours still fall under rule 9.

Rule of `check_css` for boxes:

14. A box look outside a shared part is a problem: a rule that sets both a border (`border`, or `border-top`, `-right`, `-bottom`, `-left`, with a value other than `0` or `none`) and a background (`background` or `background-color`, other than `none` or `transparent`). Allowed when the rule's first selector is a shared part's (`.panel`, `.callout`, `.btn`, `.chip`, `.tip`, the field rule `input:not([type=checkbox], [type=file])`) or a one-off in the script's named list: `header`, `.iconbtn` (theme button), `.stack::before` (index card stack), `.icard` (index card), `#side` and `.side-head` (Learn side panel), `.editor textarea`, `.editor .cm-editor` and `.editor .cm-gutters` (code editor), `.out` (output box), `.rate` (rating row), `#loc-frame` (drill frame), `.map-btn` (question map button). A new box uses `.panel` or `.callout`, or joins the list with its reason. Limit: a border and a background set in two different rules are not seen together.

Rules of `check_assets`:

12. The manifest's `theme_color` and `background_color`, and every hex colour in the icon, equal the Light value of some token. These files cannot read tokens.

Limit: a stylesheet that a script passes in as one `${…}` is not read (rule 13).

Not checked: `src/locators/pages/` (frozen copies of e2e-casebook pages with their own stylesheet; the drill colours them from the tokens when it draws them) and `vendor/` (third-party code).

## One-offs found (2026-11-29, before the change)

The check, run on the page before this phase, reported 604 problems.

| Kind | Problems | Distinct values |
|---|---|---|
| Colours written out in `src/style.css` | 21 | 17: `#000`, `#fff`, `#999`, `#2c3440`, `#3a4a6b`, `#7d8799`, `#7dd3fc`, `#86efac`, `#9fe0a8`, `#aab4c4`, `#c4a7ff`, `#c7d2fe`, `#e2e8f0`, `#ffc48a`, `rgba(0,0,0,.18)`, `rgba(0,0,0,.2)`, `rgba(255,255,255,.05)` |
| Font sizes | 107 | 20: 12, 13, 13.5, 14, 15, 16, 17, 17.5, 18, 18.5, 19, 20, 21, 22, 24, 27, 30, 32, 36, 46 px |
| Corners | 42 | 7: 2, 3, 4, 5, 6, 8, 99 px |
| Spacing | 393 | 37, among them 1, 3, 5, 7, 9, 11, 13, 18, 22, 26, 30, 34, 36, 60, 100, 140 px |
| Tokens missing from the block | 30 | the three scales |
| Inline styles in scripts | 10 | `margin:0` (3), one button row written 3 times, `line-height:1.4` (2), `padding:16px`, `text-align:right` |
| Colour in a script | 1 | the drill's match highlight `#e8590c` |

Repeated rules found by reading: the section heading written 5 times (6 with the cheat sheet's); the 2 px ruled top 6 times; 6 field looks (2 border colours, 2 backgrounds, 2 corners, 5 paddings); 4 table looks and none on the cheat sheet; 9 callout boxes with 5 paddings and 3 corner sets; 3 tag shapes; 2 bar tracks. Three rules pointed at names that no longer exist (`#ad-match`, `#ad-result`, `.ad-topic-row`).

## Failure modes

Each line is covered by at least one test. Numbers continue from `docs/phase8-spec.md`. "Both themes" means Light and Dark, set with `localStorage['qa-bank-theme']`.

### The check

75. `check_css` of the real `src/style.css` returns no problems, and `main()` exits 0 on the repository.
76. A rule with a colour written out is reported, one case each: a 3-digit hex, a 6-digit hex, `rgba()`, `hsl()`, a colour name in `color`, a hex inside `box-shadow`, a hex inside `@media`, a hex with `!important`. The same rule with `var(--acc)`, `currentColor`, `transparent` or `color-mix(in srgb, var(--acc) 13%, transparent)` is not.
77. `font-size:15px` is reported, and so are `font-size:var(--fs-15)` (undefined token), `font:600 15px/1.2 var(--serif)` and `font-size:.9em` on `.note`. `font-size:var(--fs-14)`, `font:600 var(--fs-30)/1.2 var(--serif)`, `font:inherit` and `font-size:.88em` on `.qlink code` are not.
78. `border-radius:5px` and `border-radius:0 5px 5px 0` are reported; `var(--r-4)`, `0`, `50%` and `0 var(--r-4) var(--r-4) 0` are not.
79. `padding:9px 18px`, `margin-top:15px`, `gap:5px` and `padding:calc(14px + env(safe-area-inset-bottom))` are reported; `padding:var(--sp-8) var(--sp-16)`, `margin:0 auto`, `gap:var(--sp-6)` and `padding:calc(var(--sp-14) + env(safe-area-inset-bottom))` are not. `width:310px`, `top:26px`, `line-height:36px` and `border:1px solid var(--line)` are not reported.
80. A token block that lacks `--fs-16`, gives `--sp-8` another value, or adds `--fs-15` is reported. A colour token added to Light only is reported; a token added to Dark only is reported.
81. `check_script`: `style="margin:0"` and `style="display:flex;gap:10px"` are reported; `style="width:${w}"` is not. `.style.color = …`, `.style.cssText = …` and `style.setProperty(…)` are reported; `.style.width = …` is not. A hex colour or `rgba()` in the text is reported. `v('--nope')` is reported; `v('--acc')` is not. `matchMedia('(max-width:861px)')` is reported; `matchMedia('(max-width:860px)')` is not.
82. `check_assets`: the real manifest and icon pass. A manifest with `theme_color` `#123456` is reported; an icon with `fill="#123456"` is reported.
83. `src/locators/pages/style.css` holds colours written out, and `main()` still exits 0: the folder is not checked.
108. `check_script` on a script holding `<style>…</style>`: `font-size:15px`, `border-radius:5px`, `padding:9px`, `padding:${gap}px` and `color:red` inside it are reported, also when the `<style>` text spans several lines; `font-size:${v('--fs-14')}`, `border-radius:${v('--r-4')}`, `margin:0 auto`, `outline:3px solid ${v('--match')}` and `<style>${css}</style>` are not. The message names the script and the line of the declaration.
109. Rule 14: `.note-box { border:1px solid var(--line); background:var(--card); }` is reported, and so are `.note-box { border-left:3px solid var(--acc); background:var(--acc-soft); }` and the same rule inside `@media`. Not reported: `.panel` with the same look, `.note-box` with `border:0` or `border:none` and a background, `.note-box` with a border and `background:transparent`, `.note-box` with only `border-color` and a background, and `.out` with a border and a background (a named one-off).

### Fonts (both themes)

84. In a quiz answer with a follow-up chain, `.fu-next` (`Show follow-up answer`) and `.prompt-btn` (`Copy prompt for a chat`) show the sans font, and so does `.prompt-status` after the prompt was copied.
85. In every view of "Views to walk", every `button` except `.logo`, and every `input`, `select` and `textarea` outside the monospace list, shows the sans font.
86. In every view of "Views to walk", every visible element with text of its own has a computed font size of 12, 13, 14, 16, 18, 21, 24, 30, 36 or 46 px, or 27 px on `.icard-q`. Skipped: `code` elements inside text, everything inside `.cm-editor`, and the frozen page inside `#loc-frame`.
87. The monospace fields of "Fonts" rule 3 show a monospace font at 13 px. Not tested: `.editor textarea`, which shows only until the editor loads.

### Parts (both themes)

88. Section headings: every member has the same computed font (family, weight, size 30 px), across home, shared list, cheat sheet, setup and a round's summary.
89. Ruled top: every member has a 2 px solid top border in the colour of `--fg`.
90. Buttons: every `.btn` has corner 6 px and a 1 px border; a plain `.btn` is 16 px, a `.btn.small` and a `.btn` in `.edbar` 14 px, `#mix-start` 18 px, a rating button 16 px.
91. Chips: every `.chip` is 14 px with a pill corner (computed radius 99px); every link in `.sources` is 13 px with a pill corner.
92. Bars: every `.bar` and the header's `.meter` have the background colour of `--track`, and are 6 px high (`#plan-bar` 10 px).
93. Tags: every `.tag`, every `.tier` and `#tab-review .badge` are 12 px, weight 600, pill corner.
94. Fields: every member has a border in the colour of `--muted`, the background of `--card`, corner 6 px and 16 px text (13 px for the monospace fields). Checked on: `#lsearch`, `#gsearch`, `#mix-size`, `#exam-date`, `#rq-topic`, `#loc-page`, `#loc-input`, the note in Learn, the leech note, `#card-q`, `#card-a`, `#card-company`, `#mock-text`, `#job-text`, `#share-link`, `.prompt-text`.
95. A field's border reaches 3:1 against the background behind the field, for `#lsearch`, `#gsearch`, `#job-text` and the note in Learn.
96. Panels: `.card`, `.loc-panel` and `.block` have the background of `--card`, a 1 px border in the colour of `--line` and corner 4 px.
97. Callouts: every member that can be shown has a 3 px left border, no top, right or bottom border, padding 14 px 20 px and corners 0 4px 4px 0. The left border has its tone's colour. Checked on `.say`, `.trap`, `#backlog`, `.leech`, `#tx-ask`, `.rh-prompt-row`, `.casebook`, `#save-error`.
98. Tables: in an answer, on the cheat sheet, in `.mock-times` and `#tx-topics`, every cell has padding 8 px 10 px and a 1 px bottom border; in a SQL result (`.out table`) every cell has padding 4 px 8 px and a 1 px border on all four sides.
99. Tooltip: the open `.tip` has the background of `--card`, a 1 px border in the colour of `--line`, corner 6 px and 14 px sans text.
100. Corners: in every view of "Views to walk", every element's computed corner is 0, 2, 4, 6 or 99 px, or 50%. Skipped: inside `.cm-editor` and inside `#loc-frame`.

### Drill, job ad, screen and contrast

101. The drill's match highlight is an outline in the colour of `--match`, in both themes; switching the theme with the drill open changes it with the page.
102. A 37-character locator still fits `#loc-input` without scrolling (the existing test in `tests/locators.spec.ts` keeps passing; no new test).
103. Job-ad result: in each `.job-topic-row`, the tick box's right edge is at most 16 px left of the topic name's left edge, and the matched words (`.small`) start under the name, not under the tick box.
104. On a 390 px screen (tag `@narrow`), no view of "Views to walk" scrolls sideways.
105. Contrast, both themes, at least 4.5:1: the text of a plain `.btn`, a `.btn.primary`, a `.chip`, a `.chip.on`, each `.tag` kind in Review, each `.tier`, and each callout tone's text (`.say`, `.trap`, `.leech`, `.casebook`).
106. No element's inline `style` holds anything but `width`, in every view of "Views to walk". Skipped: inside `.cm-editor`, where the editor library sets its own.
107. In every view of "Views to walk", every element that a member selector of a section heading, question title, panel title, sub-heading, ruled top, panel or callout matches carries that part's class, and a callout member carries its tone class. Hidden members count (`#save-error`).

## Views to walk

A test that says "every view" visits these, each from seeded progress:

| View | How to reach it |
|---|---|
| Home | `go('home')`; progress with known, shaky and missed questions, an overdue backlog, a study plan and rated days, so `#backlog`, `#plan`, `#ready`, `#activity` and `#my-cards` show |
| Home tooltip | hover or focus the `?` in `.toc-note` |
| Home search | type `topic:sql tier:core` in `#gsearch`, press `#gsearch-share` |
| Learn | `go('learn', '01-playwright')`, open a question, open its `details.block` parts |
| Setup | the Quiz tab; each mode chip `#mode-quiz`, `#mode-timed`, `#mode-mock`, `#mode-code`; `#src-job` with an ad matched |
| Quiz | a round: question, `Show answer`, a confidence button, the shown answer with `.rate`; a question with follow-ups; the round's summary |
| Timed exam | `startExam` from `tests/phase8-helpers.ts`; `#tx-finish` shows `#tx-ask`; `#tx-yes` shows `#tx-topics` |
| Mock | mode `mock`, type in `#mock-text`, `#mock-show`; the summary's `.mock-times` |
| Rehearsal | mode `code`, tick two `.rh-task`, `#rh-start`; `.rh-prompt-row` shows |
| Review | `go('review')` |
| Cheat sheet | Learn, `#sheet-open` |
| Shared list | open `#set=q0001-q0006` |
| Drill | `go('locators')`, pick a page in `#loc-page`, type a locator |
| Own card form | `#card-add` on Home |
| SQL task | open `#q1030`, press `.check-btn`: `.out table` and `.verdict` show |

## Page parts the tests use

| Part | Selector |
|---|---|
| Token values | `getComputedStyle(document.documentElement).getPropertyValue('--name')` |
| Theme | `html[data-theme]`, `localStorage['qa-bank-theme']` (`light` or `dark`), `#theme-btn` |
| Answer buttons | `.fu-next`, `.prompt-btn`, `.prompt-status`, `.edbar .btn`, `.run-btn`, `.check-btn` |
| Headings | the members in "The nine parts" |
| Job ad | `#src-job`, `#job-text`, `#job-match`, `.job-topic-row` (a tick box `.job-topic`, the name, a `.small` line of matched words) |
| Drill | `#loc-page`, `#loc-input`, `#loc-frame`, `[data-qa-match]` inside the frame |
| Leech note | `.leech` in a shown quiz answer, for a question with `fails` of 4 or more |
| Save error | `#save-error` (shown when saving fails; `open({ fullStorage: true })` in `tests/fixtures.ts`) |
