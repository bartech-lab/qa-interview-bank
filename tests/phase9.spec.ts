// Phase 9 (docs/phase9-spec.md): one look across the page. Written from the spec only, then run on the page from before the change.
// "FMn" is failure mode n of docs/phase9-spec.md. The tests read computed styles in the browser; they do not read the stylesheet.
// FM75 to FM83 (the style check) are in tests/tools/test_style_check.py. FM102 has no new test (tests/locators.spec.ts keeps it).
import type { Page } from '@playwright/test';
import { test, expect, goTo, marks, type OpenOpts } from './fixtures';
import { NOW, openSetup, sizeBtn, startBtn, card, addCardViaForm } from './phase6-helpers';
import { openById, task, upgraded, check, run } from './code-helpers';
import {
  D, bankQ, ALL, CHAIN3, entry, seedOf, mixOf, showBtn, rate, showFu, startExam, lowestContrast,
} from './phase8-helpers';

test.use({ actionTimeout: 5_000 });

const THEMES = ['light', 'dark'] as const;
type Theme = (typeof THEMES)[number];
type Open = (o?: OpenOpts) => Promise<Page>;
type Visit = (name: string) => Promise<void>;

// ---- seeded progress: known, shaky and missed questions, an overdue backlog, a study plan, rated days, own cards, a leech ----
const LEECH_ID = CHAIN3[0].id;                                    // a question with three follow-ups and an e2e-casebook link (q0004 today)
const TABLE_Q = bankQ.find(q => q.id === 'q0096')!;   // an answer that shows a table (a table whose first header cell is empty, as in q0003, is not drawn as one)
const PROG = {
  known: marks([...ALL.slice(5, 30), ...ALL.slice(40, 70)].filter(i => i !== LEECH_ID)),
  shaky: marks(ALL.slice(30, 35).filter(i => i !== LEECH_ID)),
  missed: marks([LEECH_ID, ...ALL.slice(35, 38)]),
  fails: { [LEECH_ID]: 4 },
  notes: { [ALL[50]]: 'my note' },
  srs: Object.fromEntries(ALL.slice(40, 70).map(i => [i, entry(1, -2)])),    // 30 overdue reviews: more than the day's mix holds
  days: { [D(-1)]: 3, [D(-2)]: 12, [D(-5)]: 25 },
  plan: { len: 30, start: D(-3), base: 2 },
  cards: { u001: card('Zebra card?', 'Use an explicit quokka', 'Acme'), u002: card('Second card?', 'Another answer', 'Acme') },
  ...mixOf(ALL.slice(0, 5)),
};
async function themed(open: Open, theme: Theme, extra: OpenOpts = {}) {
  const page = await open({ time: NOW, seed: seedOf(PROG, { 'qa-bank-theme': theme }), ...extra });
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  return page;
}

// ---- reading the look of the page ----
// A token as the browser draws it: set as a colour on a temporary element, read back, removed (all in one call).
const tok = (page: Page, name: string) => page.evaluate(n => {
  const v = getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  if (!v) throw new Error(`token ${n} is empty`);
  const s = document.createElement('span');
  s.style.color = 'rgb(1, 2, 3)';
  s.style.color = v;
  document.body.appendChild(s);
  const c = getComputedStyle(s).color;
  s.remove();
  if (c === 'rgb(1, 2, 3)') throw new Error(`token ${n} is not a colour: ${v}`);
  return c;
}, name);

const rowsOf = (page: Page, sel: string, props: string[]) => page.locator(sel).evaluateAll((els, props) => {
  const sig = (e: Element) => `${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''}${[...e.classList].map(c => '.' + c).join('')} "${(e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40)}"`;
  return els.filter(e => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden').map(e => {
    const cs = getComputedStyle(e) as unknown as Record<string, string>;
    return { sig: sig(e), v: Object.fromEntries(props.map(p => [p, cs[p]])) };
  });
}, props);
// A wanted value is the exact computed text, or "^text" for "starts with" (quotes in a font name are ignored).
const matches = (got: string, want: string) => (want.startsWith('^') ? got.replace(/["']/g, '').startsWith(want.slice(1)) : got === want);
const SANS = '^Public Sans', MONO = '^ui-monospace';
const padding = (t: number, r: number, b = t, l = r) => ({ paddingTop: `${t}px`, paddingRight: `${r}px`, paddingBottom: `${b}px`, paddingLeft: `${l}px` });

// Soft-checks every visible element of `sel` against `want`; returns how many were checked (0 is allowed: the caller counts coverage).
async function look(page: Page, sel: string, want: Record<string, string>, label: string): Promise<number> {
  const rows = await rowsOf(page, sel, Object.keys(want));
  const bad = new Set<string>();
  for (const r of rows) for (const [k, w] of Object.entries(want)) if (!matches(r.v[k], w)) bad.add(`${r.sig} ${k}=${r.v[k]} (want ${w})`);
  expect.soft([...bad].slice(0, 6), `${label}: ${bad.size} of ${rows.length} ${sel}`).toEqual([]);
  return rows.length;
}
// Counts how many times each selector was seen over a walk, so a part that never showed fails hard.
function coverage(...keys: string[]) {
  const seen = new Map<string, number>(keys.map(k => [k, 0]));
  return {
    add(sel: string, n: number) { seen.set(sel, (seen.get(sel) ?? 0) + n); },
    done() { for (const [sel, n] of seen) expect(n, `${sel} was never visible in the walk`).toBeGreaterThan(0); },
  };
}

// ---- the views of "Views to walk": each reaches its states and calls visit(name) when one is on screen ----
const noop: Visit = async () => {};
const modeBtn = (p: Page, m: string) => p.locator(`#mode-${m}`);

async function home(p: Page, visit: Visit) {
  await goTo(p, 'home');
  for (const s of ['#plan', '#toc-list, .toc-list', '#my-cards', '#ready', '#activity', '#backlog']) await expect(p.locator(s).first(), s).toBeVisible();
  await visit('Home');
  await p.locator('.toc-note .info').hover();
  await expect(p.locator('.toc-note .tip')).toBeVisible();
  await visit('Home tooltip');
  await p.mouse.move(2, 2);
}
async function homeSearch(p: Page, visit: Visit) {
  await goTo(p, 'home');
  await p.locator('#gsearch').fill('topic:sql tier:core');
  await expect(p.locator('#gsearch-share')).toBeVisible();
  await p.locator('#gsearch-share').click();
  await expect(p.getByRole('textbox', { name: 'Link to these questions', exact: true })).toBeVisible();
  await visit('Home search');
  await p.locator('#gsearch').fill('');
}
async function learn(p: Page, visit: Visit) {
  await goTo(p, 'learn', '01-playwright');
  await openById(p, LEECH_ID);
  await p.locator('details.block').evaluateAll(els => els.forEach(e => { (e as HTMLDetailsElement).open = true; }));
  await expect(p.locator('#reader .leech')).toBeVisible();
  await visit('Learn');
  await p.getByRole('button', { name: 'Copy prompt for a chat', exact: true }).first().click();
  await expect(p.getByRole('textbox', { name: 'Prompt for a chat', exact: true })).toBeVisible();
  await visit('Learn prompt');
  await openById(p, TABLE_Q.id);
  await p.locator('details.block').evaluateAll(els => els.forEach(e => { (e as HTMLDetailsElement).open = true; }));
  await visit('Learn table');
}
async function setup(p: Page, visit: Visit) {
  await goTo(p, 'home');
  await openSetup(p);
  await visit('Setup quiz');
  for (const m of ['timed', 'mock', 'code']) { await modeBtn(p, m).click(); await visit(`Setup ${m}`); }
  await modeBtn(p, 'quiz').click();
  await p.getByRole('button', { name: 'Job ad', exact: true }).click();
  await p.getByRole('textbox', { name: 'Paste a job ad', exact: true }).fill('Playwright, SQL, REST API testing, Docker and CI/CD experience required.');
  await p.getByRole('button', { name: 'Find topics', exact: true }).click();
  await expect(p.locator('.job-topic-row').first()).toBeVisible();
  await visit('Setup job ad');
}
async function quiz(p: Page, visit: Visit) {
  await goTo(p, 'home');
  await p.evaluate(id => (window as unknown as { eval: (s: string) => void }).eval(`startQuiz(Q.filter(q => q.id === '${id}'))`), LEECH_ID);
  await expect(showBtn(p)).toBeVisible();
  await visit('Quiz question');
  await p.getByRole('button', { name: 'Sure', exact: true }).click();
  await expect(p.locator('.rate')).toBeVisible();
  await visit('Quiz answer');
  for (let i = 0; i < 4 && await showFu(p).count(); i++) { await showFu(p).click(); }
  await visit('Quiz follow-ups');
  await p.getByRole('button', { name: 'Copy prompt for a chat', exact: true }).first().click();
  await expect(p.locator('.prompt-status')).not.toHaveText('');
  await visit('Quiz prompt');
  await rate(p, 'known').click();
  await expect(p.locator('.summary')).toBeVisible();
  await visit('Quiz summary');
}
async function timed(p: Page, visit: Visit) {
  await goTo(p, 'home');
  await startExam(p, { size: '10' });
  await visit('Timed exam');
  await p.getByRole('button', { name: 'Finish', exact: true }).click();
  await expect(p.locator('#tx-ask')).toBeVisible();
  await visit('Timed ask');
  await p.getByRole('button', { name: 'Yes, finish', exact: true }).click();
  await expect(p.locator('#tx-topics')).toBeVisible();
  await visit('Timed result');
}
async function mock(p: Page, visit: Visit) {
  await goTo(p, 'home');
  await openSetup(p);
  await modeBtn(p, 'mock').click();
  await sizeBtn(p, '10').click();
  await startBtn(p).click();
  await p.getByRole('textbox', { name: 'Your answer (optional, not saved)', exact: true }).fill('my spoken answer');
  await visit('Mock question');
  await p.getByRole('button', { name: 'Show answer Space', exact: true }).click();
  await rate(p, 'known').waitFor();
  await visit('Mock answer');
  for (let i = 0; i < 12 && !(await p.locator('.mock-times').count()); i++) {
    await rate(p, 'known').click();
    if (await showBtn(p).isVisible()) await showBtn(p).click();
  }
  await expect(p.locator('.mock-times')).toBeVisible();
  await visit('Mock summary');
}
async function rehearsal(p: Page, visit: Visit) {
  await goTo(p, 'home');
  await openSetup(p);
  await modeBtn(p, 'code').click();
  await p.locator('.rh-task').nth(0).check();
  await p.locator('.rh-task').nth(1).check();
  await visit('Rehearsal setup');
  await p.getByRole('button', { name: 'Start rehearsal', exact: true }).click();
  await expect(p.locator('.rh-prompt-row')).toBeVisible();
  await visit('Rehearsal');
}
async function review(p: Page, visit: Visit) {
  await goTo(p, 'review');
  await expect(p.getByRole('combobox', { name: 'Topic', exact: true })).toBeVisible();
  await visit('Review');
}
async function sheet(p: Page, visit: Visit) {
  await goTo(p, 'learn', '02-typescript-javascript');  // this topic's sheet holds a table (q0189)
  await p.getByRole('button', { name: 'Cheat sheet', exact: true }).click();
  await expect(p.locator('#sheet')).toBeVisible();
  await visit('Cheat sheet');
}
async function shared(p: Page, visit: Visit) {
  await goTo(p, 'home');
  await p.evaluate(() => { location.hash = '#set=q0001-q0006'; });
  await expect(p.locator('#shared')).toBeVisible();
  await visit('Shared list');
}
async function drill(p: Page, visit: Visit) {
  await goTo(p, 'locators');
  await expect(p.locator('#locators')).toBeVisible();
  await p.getByRole('combobox', { name: 'Frozen page', exact: true }).selectOption({ index: 0 });
  await p.getByRole('textbox', { name: 'Locator', exact: true }).fill("getByRole('button')");
  await expect(p.frameLocator('#loc-frame').locator('body *').first()).toBeAttached();
  await visit('Drill');
}
async function cardForm(p: Page, visit: Visit) {
  await goTo(p, 'home');
  await p.getByRole('button', { name: 'Add a card', exact: true }).click();
  await expect(p.getByRole('textbox', { name: 'Question', exact: true })).toBeVisible();
  await visit('Own card form');
}
async function sqlTask(p: Page, visit: Visit) {
  await task(p, 'q1030', 'SELECT * FROM customers ORDER BY id;');
  await run(p);
  await expect(p.locator('.out table').first()).toBeVisible();
  await visit('SQL task');
  await check(p);
  await visit('SQL verdict');
}
const VIEWS = [home, homeSearch, learn, setup, quiz, timed, mock, rehearsal, review, sheet, shared, drill, cardForm, sqlTask];
const NAMES = ['Home', 'Home search', 'Learn', 'Setup quiz', 'Setup job ad', 'Quiz answer', 'Timed result', 'Mock summary', 'Rehearsal', 'Review', 'Cheat sheet', 'Shared list', 'Drill', 'Own card form', 'SQL task'];
// Runs `views`; a visit handler gets the name. Fails hard when a view of NAMES was not visited.
async function walkWith(p: Page, handler: Visit, views = VIEWS) {
  const names: string[] = [];
  for (const v of views) await v(p, async n => { names.push(n); await handler(n); });
  if (views === VIEWS) expect(names, 'every view was visited').toEqual(expect.arrayContaining(NAMES));
}

// ---- one scan of the page for FM85, FM86, FM100 and FM106 ----
type Scan = { fonts: string[]; sizes: string[]; corners: string[]; inline: string[]; parts: string[]; n: { fonts: number; sizes: number; corners: number; parts: number } };
const scan = (p: Page): Promise<Scan> => p.evaluate(() => {
  const sig = (e: Element) => `${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''}${[...e.classList].map(c => '.' + c).join('')} "${(e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40)}"`;
  const shown = (e: Element) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
  const all = [...document.querySelectorAll('body *')].filter(e => !e.closest('script, style, noscript'));
  const sizes = new Set(['12px', '13px', '14px', '16px', '18px', '21px', '24px', '30px', '36px', '46px']);
  const radii = new Set(['0px', '2px', '4px', '6px', '99px', '50%']);
  const out: Scan = { fonts: [], sizes: [], corners: [], inline: [], parts: [], n: { fonts: 0, sizes: 0, corners: 0, parts: 0 } };
  const seen = new Set<string>();
  const add = (list: string[], s: string) => { if (!seen.has(list === out.fonts ? 'f' + s : list === out.sizes ? 's' + s : list === out.corners ? 'c' + s : 'i' + s)) { seen.add(list === out.fonts ? 'f' + s : list === out.sizes ? 's' + s : list === out.corners ? 'c' + s : 'i' + s); list.push(s); } };
  const mono = '#loc-input, .share-link, .prompt-text, textarea.prediction, .editor textarea, .cm-editor, .cm-editor *, .out, .out *';
  for (const e of all) {
    if (e.closest('.cm-editor')) { continue; }
    const cs = getComputedStyle(e);
    if (shown(e)) {
      out.n.corners++;
      for (const k of ['borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomRightRadius', 'borderBottomLeftRadius'] as const) {
        const v = cs[k];
        if (!v.split(' ').every(x => radii.has(x))) add(out.corners, `${sig(e)} ${k}=${v}`);
      }
      if ([...e.childNodes].some(n => n.nodeType === 3 && n.textContent!.trim()) && !e.closest('code')) {
        out.n.sizes++;
        if (!sizes.has(cs.fontSize) && !(cs.fontSize === '27px' && e.matches('.icard-q'))) add(out.sizes, `${sig(e)} font-size=${cs.fontSize}`);
      }
      if (e.matches('button, input, select, textarea') && !e.matches('.logo') && !e.matches(mono)) {
        out.n.fonts++;
        if (!cs.fontFamily.replace(/["']/g, '').startsWith('Public Sans')) add(out.fonts, `${sig(e)} font-family=${cs.fontFamily}`);
      }
    }
  }
  // FM107: the member selectors of the spec's parts table; each member carries the part's class (hidden ones too)
  const PARTS: [string, string][] = [
    ['sec-title', '.plan h2, .toc h2, #my-cards h2, .ready h2, .activity h2, .shared h1, .sheet h1, .setup h2, .summary h2'],
    ['q-title', '.article h2, .qcard h2'],
    ['panel-title', '.side-title, .loc-panel h2'],
    ['sub-title', '.setup h3, .loc-panel h3'],
    ['ruled', '.toc-list, .rq-list, .card-rows, .heatmap, #ready-intro, .plan > p:first-of-type'],
    ['panel', '.card, .loc-panel, .block'],
    ['callout', '.say, .trap, .backlog, .leech, .tx-ask, .rh-prompt-row, .mock-guide-box, .casebook, #save-error'],
    ['warn', '.trap, .backlog, .tx-ask'],
    ['bad', '.leech, #save-error'],
    ['plain', '.casebook'],
  ];
  for (const [cls, members] of PARTS) for (const e of document.querySelectorAll(members)) {
    out.n.parts++;
    if (!e.classList.contains(cls)) add(out.parts, `${sig(e)} lacks .${cls}`);
  }
  for (const e of document.querySelectorAll('[style]')) {
    if (e.closest('.cm-editor, script, style')) continue;
    const props = [...(e as HTMLElement).style];
    if (props.some(p => p !== 'width')) add(out.inline, `${sig(e)} style="${e.getAttribute('style')}"`);
  }
  return out;
});
const cap = (l: string[]) => l.slice(0, 8).join(' | ') + (l.length > 8 ? ` ... (+${l.length - 8})` : '');

for (const theme of THEMES) {
  test(`FM85, FM86, FM100, FM106, FM107: every view in the ${theme} theme: sans controls, sizes on the scale, corners on the scale, no inline style but width, members carry their part's class`, async ({ open }) => {
    test.setTimeout(120_000);
    const page = await themed(open, theme);
    const total = { fonts: 0, sizes: 0, corners: 0, parts: 0 };
    await walkWith(page, async name => {
      const s = await scan(page);
      total.fonts += s.n.fonts; total.sizes += s.n.sizes; total.corners += s.n.corners; total.parts += s.n.parts;
      expect.soft(s.fonts.length, `FM85 ${name}: controls not in the sans font: ${cap(s.fonts)}`).toBe(0);
      expect.soft(s.sizes.length, `FM86 ${name}: font size off the scale: ${cap(s.sizes)}`).toBe(0);
      expect.soft(s.corners.length, `FM100 ${name}: corner off the scale: ${cap(s.corners)}`).toBe(0);
      expect.soft(s.inline.length, `FM106 ${name}: inline style beyond width: ${cap(s.inline)}`).toBe(0);
      expect.soft(s.parts.length, `FM107 ${name}: a member without its part's class: ${cap(s.parts)}`).toBe(0);
    });
    expect(total.fonts, 'FM85 looked at controls').toBeGreaterThan(50);
    expect(total.sizes, 'FM86 looked at text').toBeGreaterThan(500);
    expect(total.corners, 'FM100 looked at elements').toBeGreaterThan(1000);
    expect(total.parts, 'FM107 looked at part members').toBeGreaterThan(50);
  });
}

test('FM104: on a 390 px screen no view scrolls sideways @narrow', { tag: '@narrow' }, async ({ open }) => {
  test.setTimeout(120_000);
  const page = await themed(open, 'light');
  test.skip((page.viewportSize()?.width ?? 0) > 500, 'a phone-size check');
  const wide: string[] = [];
  await walkWith(page, async name => {
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (over > 0) wide.push(`${name} (+${over}px)`);
  });
  expect(wide, 'views wider than the screen').toEqual([]);
});

// ---- fonts ----
for (const theme of THEMES) {
  test(`FM84: in a quiz answer with follow-ups the follow-up button, the prompt button and the prompt status are sans (${theme})`, async ({ open }) => {
    const page = await themed(open, theme);
    await quiz(page, async name => {
      if (name === 'Quiz answer') {
        expect(await look(page, '.fu-next', { fontFamily: SANS }, 'FM84'), '.fu-next shows').toBeGreaterThan(0);
        expect(await look(page, '.prompt-btn', { fontFamily: SANS }, 'FM84'), '.prompt-btn shows').toBeGreaterThan(0);
      }
      if (name === 'Quiz prompt') expect(await look(page, '.prompt-status', { fontFamily: SANS }, 'FM84'), '.prompt-status shows').toBeGreaterThan(0);
    });
  });
}

test('FM87: the monospace fields, the code editor, the output box and code blocks show monospace at 13 px', async ({ open }) => {
  const page = await themed(open, 'light');
  const cov = coverage('.share-link', '.prompt-text', '#loc-input', 'textarea.prediction', '.cm-editor', '.body pre', '.out');
  const mono = { fontFamily: MONO, fontSize: '13px' };
  const v: Visit = async name => {
    if (name === 'Home search') cov.add('.share-link', await look(page, '.share-link', mono, 'FM87'));
    if (name === 'Learn prompt') cov.add('.prompt-text', await look(page, '.prompt-text', mono, 'FM87'));
    if (name === 'Drill') cov.add('#loc-input', await look(page, '#loc-input', mono, 'FM87'));
  };
  await homeSearch(page, v); await learn(page, v); await drill(page, v);
  await openById(page, 'q0236');                                     // a predict question: its prediction box
  cov.add('textarea.prediction', await look(page, 'textarea.prediction', mono, 'FM87'));
  await openById(page, 'q1019');                                     // a TypeScript task: the editor and a code block
  await upgraded(page);
  cov.add('.cm-editor', await look(page, '.cm-editor', mono, 'FM87'));
  cov.add('.body pre', await look(page, '.body pre', mono, 'FM87'));
  await sqlTask(page, async () => { cov.add('.out', await look(page, '.out', mono, 'FM87')); });
  cov.done();
});

// ---- the parts ----
for (const theme of THEMES) {
  test(`FM88, FM89, FM90, FM91, FM92, FM93: headings, ruled tops, buttons, chips, bars and tags in the ${theme} theme`, async ({ open }) => {
    test.setTimeout(120_000);
    const page = await themed(open, theme);
    const [fg, track] = [await tok(page, '--fg'), await tok(page, '--track')];
    const ruled = '#plan > p:first-of-type, .toc-list, .rq-list, .card-rows, .heatmap, #ready-intro';
    const heads: [string, string][] = [['Home', '#plan h2, .toc h2, #my-cards h2, #ready h2, #activity h2'], ['Shared list', '#shared h1'], ['Cheat sheet', '#sheet h1'], ['Setup quiz', '.setup h2'], ['Quiz summary', '.summary h2']];
    const cov = coverage(...heads.map(([v, s]) => `FM88 ${v} ${s}`), ...ruled.split(', ').map(s => `FM89 ${s}`), 'FM90 plain', 'FM90 small', 'FM90 large', 'FM90 rate', 'FM91 chip', 'FM92 bar', 'FM92 plan', 'FM93 tag');
    const families = new Set<string>();
    await walkWith(page, async name => {
      for (const [view, sel] of heads) if (name === view) {
        cov.add(`FM88 ${view} ${sel}`, await look(page, sel, { fontWeight: '600', fontSize: '30px', lineHeight: '36px' }, `FM88 ${name}`));
        for (const r of await rowsOf(page, sel, ['fontFamily'])) families.add(r.v.fontFamily);
      }
      for (const sel of ruled.split(', ')) if (await page.locator(sel).count()) cov.add(`FM89 ${sel}`, await look(page, sel, { borderTopWidth: '2px', borderTopStyle: 'solid', borderTopColor: fg }, `FM89 ${name}`));
      await look(page, '.btn', { borderTopWidth: '1px', borderTopLeftRadius: '6px' }, `FM90 ${name}`);
      cov.add('FM90 plain', await look(page, '.btn:not(.small):not(#mix-start):not(.rate .btn):not(.edbar .btn)', { fontSize: '16px' }, `FM90 ${name}`));
      cov.add('FM90 small', await look(page, '.btn.small, .edbar .btn', { fontSize: '14px' }, `FM90 ${name}`));
      cov.add('FM90 large', await look(page, '#mix-start', { fontSize: '18px' }, `FM90 ${name}`));
      cov.add('FM90 rate', await look(page, '.rate .btn', { fontSize: '16px' }, `FM90 ${name}`));
      cov.add('FM91 chip', await look(page, '.chip:not(.small)', { fontSize: '14px', borderTopLeftRadius: '99px' }, `FM91 ${name}`));
      await look(page, '.sources a', { fontSize: '13px', borderTopLeftRadius: '99px' }, `FM91 ${name}`);
      cov.add('FM92 bar', await look(page, '.bar:not(#plan-bar), .meter', { backgroundColor: track, height: '6px' }, `FM92 ${name}`));
      cov.add('FM92 plan', await look(page, '#plan-bar', { backgroundColor: track, height: '10px' }, `FM92 ${name}`));
      cov.add('FM93 tag', await look(page, '.tag, .tier, #tab-review .badge', { fontSize: '12px', fontWeight: '600', borderTopLeftRadius: '99px' }, `FM93 ${name}`));
    });
    expect([...families].map(f => f.replace(/["']/g, '').split(',')[0]), 'FM88: one serif family for every heading').toHaveLength(1);
    expect([...families][0], 'FM88: headings are serif').not.toMatch(/Public Sans|ui-monospace/);
    cov.done();
  });

  test(`FM94, FM95, FM96, FM97, FM98, FM99: fields, panels, callouts, tables and the tooltip in the ${theme} theme`, async ({ open }) => {
    test.setTimeout(120_000);
    const page = await themed(open, theme);
    const t = Object.fromEntries(await Promise.all(['--muted', '--card', '--line', '--acc', '--warn', '--bad'].map(async n => [n, await tok(page, n)])));
    const lined = ['.article table:not(.out table):not(.judge table)', '#sheet table', '.mock-times', '#tx-topics'];
    const fieldSels = ['#gsearch', '#mix-size', '#exam-date', '#lsearch', '#reader textarea.note', '#rq-topic', '#loc-page', '.leech textarea', '#card-q', '#card-a', '#card-company', '#mock-text', '#job-text', '#loc-input', '#share-link', '.prompt-text'];
    const cov = coverage(...fieldSels.map(s => `FM94 ${s}`), 'FM96 panel', 'FM97 .say, .rh-prompt-row', 'FM97 .trap, #backlog, #tx-ask', 'FM97 .leech', 'FM97 .casebook', ...lined.map(b => `FM98 ${b}`), 'FM98 grid cells', 'FM99 tip');
    const field = (mono = false) => ({ borderTopWidth: '1px', borderTopColor: t['--muted'], backgroundColor: t['--card'], borderTopLeftRadius: '6px', fontSize: mono ? '13px' : '16px' });
    const fields: [string, string, boolean][] = [
      ['Home', '#gsearch, #mix-size, #exam-date', false], ['Learn', '#lsearch, #reader textarea.note', false], ['Review', '#rq-topic', false],
      ['Drill', '#loc-page', false], ['Quiz answer', '.leech textarea', false], ['Own card form', '#card-q, #card-a, #card-company', false],
      ['Mock question', '#mock-text', false], ['Setup job ad', '#job-text', false], ['Drill', '#loc-input', true], ['Home search', '#share-link', true], ['Learn prompt', '.prompt-text', true],
    ];
    const tone = { accent: t['--acc'], warn: t['--warn'], bad: t['--bad'], plain: t['--muted'] };
    const callouts: [string, string][] = [['.say, .rh-prompt-row', tone.accent], ['.trap, #backlog, #tx-ask', tone.warn], ['.leech', tone.bad], ['.casebook', tone.plain]];
    const calloutLook = (c: string) => ({
      borderLeftWidth: '3px', borderLeftStyle: 'solid', borderLeftColor: c, borderTopStyle: 'none', borderRightStyle: 'none', borderBottomStyle: 'none',
      ...padding(14, 20), borderTopLeftRadius: '0px', borderTopRightRadius: '4px', borderBottomRightRadius: '4px', borderBottomLeftRadius: '0px',
    });
    const worst: Record<string, number> = {};
    await walkWith(page, async name => {
      for (const [view, sel, mono] of fields) if (name === view) {
        for (const s of sel.split(', ')) cov.add(`FM94 ${s}`, await look(page, s, field(mono), `FM94 ${name}`));
      }
      if (['Home', 'Learn', 'Home search', 'Setup job ad'].includes(name)) {
        for (const s of ['#lsearch', '#gsearch', '#job-text', '#reader textarea.note']) {
          const r = await page.locator(s).evaluateAll(els => els.filter(e => e.getClientRects().length > 0).map(e => {
            const rgb = (c: string) => (c.match(/[\d.]+/g) ?? []).map(Number);
            const lin = (v: number) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
            const lum = (c: number[]) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
            let bg = [255, 255, 255];
            for (let n = e.parentElement; n; n = n.parentElement) { const c = rgb(getComputedStyle(n).backgroundColor); if (c.length > 3 ? c[3] > 0 : true) { if (c.length > 3 && c[3] === 0) continue; bg = c.slice(0, 3); break; } }
            const [hi, lo] = [lum(rgb(getComputedStyle(e).borderTopColor)), lum(bg)].sort((a, b) => b - a);
            return (hi + 0.05) / (lo + 0.05);
          }));
          if (r.length) worst[s] = Math.min(worst[s] ?? Infinity, ...r);
        }
      }
      cov.add('FM96 panel', await look(page, '.card, .loc-panel, .block', { backgroundColor: t['--card'], borderTopWidth: '1px', borderTopStyle: 'solid', borderTopColor: t['--line'], borderTopLeftRadius: '4px' }, `FM96 ${name}`));
      for (const [sel, c] of callouts) cov.add(`FM97 ${sel}`, await look(page, sel, calloutLook(c), `FM97 ${name}`));
      for (const base of lined) cov.add(`FM98 ${base}`, await look(page, `${base} th, ${base} td`, { ...padding(8, 10), borderBottomWidth: '1px', borderLeftWidth: '0px', borderRightWidth: '0px' }, `FM98 ${name}`));
      cov.add('FM98 grid cells', await look(page, '.out table th, .out table td, .judge table th, .judge table td', { ...padding(4, 8), borderTopWidth: '1px', borderRightWidth: '1px', borderBottomWidth: '1px', borderLeftWidth: '1px' }, `FM98 ${name}`));
      if (name === 'Home tooltip') cov.add('FM99 tip', await look(page, '.tip', { backgroundColor: t['--card'], borderTopWidth: '1px', borderTopColor: t['--line'], borderTopLeftRadius: '6px', fontSize: '14px', fontFamily: SANS }, 'FM99'));
    });
    for (const s of ['#lsearch', '#gsearch', '#job-text', '#reader textarea.note']) {
      expect(worst[s], `FM95 ${s} was never visible`).toBeDefined();
      expect.soft(worst[s], `FM95 ${s} border against the background behind it`).toBeGreaterThanOrEqual(3);
    }
    cov.done();
  });
}

for (const theme of THEMES) {
  test(`FM97: #save-error has the callout look with the bad tone in the ${theme} theme`, async ({ open }) => {
    const page = await themed(open, theme, { fullStorage: true });
    await page.evaluate(() => { (window as unknown as { __full: boolean }).__full = true; });
    await addCardViaForm(page, { q: 'Saved only in this tab?', a: 'Yes', company: 'Acme' });
    await expect(page.locator('#save-error')).toBeVisible();
    const bad = await tok(page, '--bad');
    const n = await look(page, '#save-error', {
      borderLeftWidth: '3px', borderLeftStyle: 'solid', borderLeftColor: bad, borderTopStyle: 'none', borderRightStyle: 'none', borderBottomStyle: 'none',
      ...padding(14, 20), borderTopLeftRadius: '0px', borderTopRightRadius: '4px', borderBottomRightRadius: '4px', borderBottomLeftRadius: '0px',
    }, 'FM97 #save-error');
    expect(n).toBe(1);
  });
}

// ---- drill, job ad, contrast ----
for (const start of THEMES) {
  test(`FM101: the drill's match highlight is an outline in --match, and it follows the theme switch (starting in ${start})`, async ({ open }) => {
    const page = await themed(open, start);
    await drill(page, noop);
    const frame = page.frameLocator('#loc-frame');
    const hit = frame.locator('[data-qa-match]').first();
    await expect(hit).toBeAttached();
    const outline = () => hit.evaluate(e => { const c = getComputedStyle(e); return { color: c.outlineColor, style: c.outlineStyle, width: c.outlineWidth }; });
    const first = await tok(page, '--match');
    await expect.poll(async () => (await outline()).color, { message: `outline in ${start}` }).toBe(first);
    const o = await outline();
    expect(o.style, 'an outline, not a fill').not.toBe('none');
    expect(parseFloat(o.width)).toBeGreaterThan(0);
    await page.locator('#theme-btn').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', start === 'light' ? 'dark' : 'light');
    const second = await tok(page, '--match');
    expect(second, 'Light and Dark have different --match values or the same colour is meant for both').toBeTruthy();
    await expect.poll(async () => (await outline()).color, { message: 'outline after the switch' }).toBe(second);
  });
}

test('FM103: job-ad result: each tick box sits beside its topic name and the matched words start under the name', async ({ open }) => {
  const page = await themed(open, 'light');
  await setup(page, noop);
  const rows = page.locator('.job-topic-row');
  const n = await rows.count();
  expect(n).toBeGreaterThan(1);
  const bad: string[] = [];
  for (let i = 0; i < n; i++) {
    const row = rows.nth(i);
    const [tick, name, words] = await Promise.all([row.locator('.job-topic'), row.locator('span').first(), row.locator('.small')].map(l => l.boundingBox()));
    const label = (await row.locator('span').first().textContent())!.trim();
    if (!tick || !name || !words) { bad.push(`${label}: a part has no box`); continue; }
    if (name.x - (tick.x + tick.width) > 16) bad.push(`${label}: the name starts ${Math.round(name.x - tick.x - tick.width)}px right of the tick box`);
    if (words.y < name.y + name.height - 1) bad.push(`${label}: the matched words are not below the name`);
    if (Math.abs(words.x - name.x) > 2 && words.x < name.x) bad.push(`${label}: the matched words start under the tick box (${Math.round(words.x)} vs name ${Math.round(name.x)})`);
  }
  expect(bad).toEqual([]);
});

for (const theme of THEMES) {
  test(`FM105: buttons, chips, tags, tiers and callouts reach 4.5:1 in the ${theme} theme`, async ({ open }) => {
    test.setTimeout(120_000);
    const page = await themed(open, theme);
    const sels = ['.btn:not(.primary)', '.btn.primary', '.chip:not(.on):not([aria-pressed=true])', '.chip.on, .chip[aria-pressed=true]', '.tag', '.tier', '.say > .lbl, .say > .lead, .say > p, .say > ul, .say > ol', '.trap', '.leech', '.casebook'];
    const cov = coverage(...sels);
    await walkWith(page, async name => {
      for (const s of sels) {
        if (!(await page.locator(s).count())) continue;
        const c = await lowestContrast(page, s);
        cov.add(s, c.checked);
        if (c.checked) expect.soft(c.lowest, `${name}: ${s} in ${theme}`).toBeGreaterThanOrEqual(4.5);
      }
    });
    cov.done();
  });
}
