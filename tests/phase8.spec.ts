// Phase 8 (docs/phase8-spec.md): follow-up chains, timed exam, readiness, activity heatmap, search with filters, cheat sheet.
// Written from the spec, the older specs and the question files only. "FMn" is failure mode n of docs/phase8-spec.md.
import fs from 'node:fs';
import type { Page } from '@playwright/test';
import {
  test, expect, addDays, ymd, goTo, openById, progress, marks, importFile, reload, load, currentId,
} from './fixtures';
import { NOW, KEY, exportOf, file, rawStore, store, openSetup, modeBtn, chip, sizeBtn, tierBtn, startBtn, card, seedWith, skipKnown, setupRoot } from './phase6-helpers';
import { upgraded, editor, runBtn, out, waitDone } from './code-helpers';
import {
  D, dayText, longDayOf, levelOf, heatDays, norm, plain, prefixOf, bankQ, byId, ALL, FILES, scopeOf, knownExcept, searchText,
  CHAIN3, NO_FU, entry, seedOf, mixOf, showBtn, rate, press, topicNames, askedId, playRound, chain, showFu, walkChain,
  clockText, mapBtn, txFinish, startExam, candOf, examOrder, rateAt, expectMap, mapCurrent, tableOf, stubPrint, prints, lowestContrast, type PQ, type Cand,
} from './phase8-helpers';

// A missing page part fails an action after 5 s with its locator named, not at the end of the 30 s test timeout.
test.use({ actionTimeout: 5_000 });

const TODAY_REAL = () => ymd(new Date());
const cells = (p: Page) => p.locator('#heatmap .hm-cell');
const cell = (p: Page, day: string) => p.locator(`#heatmap .hm-cell[data-day="${day}"]`);
const gsearch = (p: Page) => p.locator('#gsearch');
const resultIds = (p: Page) => p.locator('#gsearch-results .rq-row').evaluateAll(els => els.map(e => e.getAttribute('data-id')));
const THEMES = ['light', 'dark'] as const;
// The ids of `ids` that a saved mark list holds. The exam tests mark every other question known to shrink the pool, so a whole list cannot be compared.
const within = (m: Record<string, unknown> | undefined, ids: string[]) => ids.filter(i => m && i in m).sort();

// ---- parts shared by more than one idea ----
const C3 = CHAIN3.map(q => q.id);
const startMix = async (page: Page) => { await page.locator('#mix-start').click(); await expect(showBtn(page)).toBeVisible(); };
type Prog = { known: Record<string, number>; shaky: Record<string, number>; missed: Record<string, number>; srs: Record<string, unknown>; cards?: Record<string, unknown> };
const sc = (file: string) => scopeOf(file).map(q => q.id);
// Twelve topics in twelve different states: partly ready, due, not started, Niche only, nothing but shaky marks, a review entry alone, fully ready.
function readyProgress(): Prog {
  const known: Record<string, number> = {}, shaky: Record<string, number> = {}, missed: Record<string, number> = {}, srs: Record<string, unknown> = {};
  const K = (ids: string[]) => ids.forEach(i => { known[i] = 1; });
  const pw = sc(FILES[0]);
  K(pw.slice(0, 51));                                                              // 44 ready: five due today, two due yesterday; three due tomorrow stay ready
  pw.slice(0, 5).forEach(i => { srs[i] = entry(1, 0); });
  pw.slice(5, 8).forEach(i => { srs[i] = entry(1, 1); });
  pw.slice(8, 10).forEach(i => { srs[i] = entry(1, -1); });
  K(bankQ.filter(q => q.file === FILES[1] && q.tier === 'Niche').slice(0, 3).map(q => q.id));   // Niche only: not started
  K(sc(FILES[2]).slice(0, 10)); sc(FILES[2]).slice(10, 15).forEach(i => { shaky[i] = 1; });
  sc(FILES[3]).slice(0, 4).forEach(i => { shaky[i] = 1; });
  sc(FILES[4]).slice(0, 3).forEach(i => { srs[i] = entry(0, 1); });                // seen by a review entry alone
  K(sc(FILES[5]).slice(0, 40));
  K(sc(FILES[7]));                                                                 // every question ready
  K(sc(FILES[8]).slice(0, 9)); sc(FILES[8]).slice(0, 9).forEach(i => { srs[i] = entry(0, 0); });   // all due today
  sc(FILES[9]).slice(0, 2).forEach(i => { missed[i] = 1; }); K(sc(FILES[9]).slice(2, 6));
  K(sc(FILES[11]).slice(0, 22));
  return { known, shaky, missed, srs, cards: { u001: card('My card?', 'a') } };
}
const CARDS3 = { u001: card('Zebra card?', 'Use an explicit quokka'), u002: card('Second card?', 'Another answer'), u003: card('Third card?', 'Third answer') };
const cardOrder = ['u001', 'u002', 'u003'];
const sheet = (p: Page) => p.locator('#sheet');
const item = (p: Page, id: string) => p.locator(`#sheet .sheet-item[data-id="${id}"]`);
const sheetIds = (p: Page) => p.locator('#sheet .sheet-item').evaluateAll(els => els.map(e => e.getAttribute('data-id')));
const sheetGroup = (p: Page) => sheet(p).getByRole('group', { name: 'Questions', exact: true });
async function openSheet(page: Page, file: string) {
  await goTo(page, 'learn', file);
  await page.getByRole('button', { name: 'Cheat sheet', exact: true }).click();
  await expect(sheet(page)).toBeVisible();
}
const idsOf = (qs: PQ[]) => qs.map(q => q.id);

// A clocked page with this progress; `extra` adds other localStorage entries (the theme).
// Chromium can drop a localStorage write made right before a reload (see code-helpers.task), so a theme that did not arrive is written again.
async function openWith(open: (o?: import('./fixtures').OpenOpts) => Promise<Page>, p: Record<string, unknown>, extra: Record<string, string> = {}, time: Date = NOW) {
  const page = await open({ time, seed: seedOf(p, extra) });
  const theme = extra['qa-bank-theme'];
  for (let i = 0; theme && i < 3 && (await page.evaluate(() => localStorage.getItem('qa-bank-theme'))) !== theme; i++) {
    await page.evaluate(seed => { for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, v); }, seedOf(p, extra));
    await reload(page);
  }
  return page;
}
// Writes new progress into a page that is already open, and reloads it.
async function reseed(page: Page, p: Record<string, unknown>) {
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY, progress(p)]);
  await reload(page);
}
// One rating from Learn: opens the question and presses Mark as known.
async function learnKnown(page: Page, id: string) { await openById(page, id); await page.locator('.known-btn').click(); }

// =====================================================================================================
// Saved progress (FM1 to FM8)
// =====================================================================================================
test.describe('Saved progress and activity heatmap (idea 28)', () => {

  test('FM1: progress from before this version (no days) loads unchanged; the heatmap says no ratings yet; the first save adds only days', async ({ open }) => {
    const a = ALL;
    const seeded = {
      known: marks([a[0], a[1]]), shaky: marks([a[2]]), missed: marks([a[3]]), notes: { [a[4]]: 'my note' }, code: { [a[5]]: '// mine' },
      srs: { [a[0]]: entry(1, 10), [a[1]]: entry(2, 20), [a[3]]: entry(0, -1) }, sure: { [a[3]]: 1 }, fails: { [a[3]]: 3 },
      plan: { len: 30, start: D(-3), base: 2 }, ...mixOf(a.slice(10, 15)),
    };
    const page = await openWith(open, seeded);
    await expect(page.locator('#activity-line')).toHaveText('No ratings yet in the last 26 weeks.');
    await expect(page.locator('#plan-title')).toHaveText('1-month plan: Core + Standard, day 4 of 30');
    await learnKnown(page, a[6]);
    const s = await store(page);
    for (const k of ['shaky', 'missed', 'notes', 'code', 'sure', 'fails', 'plan', 'mix', 'mixSize']) expect(s[k], k).toEqual((seeded as Record<string, unknown>)[k]);
    expect(s.known).toEqual(marks([a[0], a[1], a[6]]));
    expect(s.srs[a[0]]).toEqual(seeded.srs[a[0]]);
    expect(s.srs[a[3]]).toEqual(seeded.srs[a[3]]);
    expect(s.days).toEqual({ [D(0)]: 1 });
    await goTo(page, 'home');
    await expect(page.locator('#activity-line')).toHaveText('1 question rated on 1 day in the last 26 weeks.');
  });

  test('FM2: bad days entries are dropped one by one, the good ones and the other keys load, no page error', async ({ open }) => {
    const a = ALL;
    const page = await openWith(open, {
      known: marks([a[0]]), notes: { [a[1]]: 'kept' },
      days: { '2026-02-30': 3, [D(-2)]: 0, [D(-3)]: '3', [D(-4)]: 2.5, [D(-7)]: -1, [D(-8)]: 1000001, [D(-5)]: 4, [D(-6)]: 1000000, [D(-9)]: 1 },
    });
    for (const [off, n] of [[-5, '4'], [-6, '1000000'], [-9, '1'], [-2, '0'], [-3, '0'], [-4, '0'], [-7, '0'], [-8, '0']] as const) {
      await expect(cell(page, D(off)), `day ${D(off)}`).toHaveAttribute('data-n', n);
    }
    await expect(cell(page, D(-6))).toHaveAttribute('data-level', '4');
    await expect(page.locator('#activity-line')).toHaveText(/^1,?000,?005 questions rated on 3 days in the last 26 weeks\.$/);
    await learnKnown(page, a[2]);
    const s = await store(page);
    expect(s.days).toEqual({ [D(-5)]: 4, [D(-6)]: 1000000, [D(-9)]: 1, [D(0)]: 1 });
    expect(s.known).toEqual(marks([a[0], a[2]]));
    expect(s.notes).toEqual({ [a[1]]: 'kept' });
  });

  test('FM2: days that is an array is dropped whole; the rest loads and the next save starts days again', async ({ open }) => {
    const a = ALL;
    const page = await openWith(open, { known: marks([a[0]]), days: [1] });
    await expect(page.locator('#activity-line')).toHaveText('No ratings yet in the last 26 weeks.');
    await learnKnown(page, a[1]);
    const s = await store(page);
    expect(s.days).toEqual({ [D(0)]: 1 });
    expect(Object.keys(s.known).sort()).toEqual([a[0], a[1]].sort());
  });

  const BAD_DAYS: [string, unknown][] = [
    ['an impossible day', { '2026-02-30': 3 }],
    ['a count of 0', { [D(-1)]: 0 }],
    ['a count of -1', { [D(-1)]: -1 }],
    ['a count as a string', { [D(-1)]: '3' }],
    ['a count of 2.5', { [D(-1)]: 2.5 }],
    ['a count of 1000001', { [D(-1)]: 1000001 }],
    ['an array', [1]],
    ['a string instead of an object', 'days'],
    ['a good entry beside a bad one', { [D(-2)]: 3, [D(-1)]: 0 }],
  ];
  for (const [name, bad] of BAD_DAYS) {
    test(`FM3: an import file whose days is ${name} is rejected whole and storage stays byte-identical`, async ({ open }) => {
      const page = await openWith(open, { known: marks([ALL[7]]), notes: { [ALL[8]]: 'mine' }, days: { [D(-3)]: 2 } });
      const before = await rawStore(page);
      await page.locator('#import-input').setInputFiles(file(exportOf({ known: marks([ALL[9]]), days: bad })));
      await expect(page.locator('#import-msg')).toHaveAttribute('data-kind', 'error');
      await expect(page.locator('#import-msg')).not.toBeEmpty();
      await expect(page.locator('#import-ask')).toBeHidden();
      expect(await rawStore(page)).toBe(before);
      await reload(page);
      expect(await rawStore(page)).toBe(before);
    });
  }

  test('FM3: an import file with good days is accepted and replaces the old days', async ({ open }) => {
    const page = await openWith(open, { known: marks([ALL[7]]), days: { [D(-3)]: 2, [D(-4)]: 6 } });
    await page.locator('#import-input').setInputFiles(file(exportOf({ known: marks([ALL[9]]), days: { [D(-2)]: 3 } })));
    await expect(page.locator('#import-ask')).toBeVisible();
    await page.getByRole('button', { name: 'Yes, replace', exact: true }).click();
    await expect(page.locator('#import-msg')).toHaveAttribute('data-kind', 'ok');
    expect((await store(page)).days).toEqual({ [D(-2)]: 3 });
    await expect(page.locator('#activity-line')).toHaveText('3 questions rated on 1 day in the last 26 weeks.');
  });

  test('FM4: export, then import into an empty page: days come back equal and the heatmap shows them', async ({ open }) => {
    const days = { [D(-3)]: 2, [D(-40)]: 5, [D(0)]: 1, [D(1)]: 4 };
    const page = await openWith(open, { known: marks([ALL[0]]), days });
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export progress', exact: true }).click()]);
    const exported = JSON.parse(fs.readFileSync((await download.path())!, 'utf8'));
    expect(exported.progress.days).toEqual(days);
    await page.getByRole('button', { name: 'Reset my progress', exact: true }).click();
    await page.getByRole('button', { name: 'Yes, reset', exact: true }).click();
    await page.locator('#import-input').setInputFiles(importFile(exported));
    await page.getByRole('button', { name: 'Yes, replace', exact: true }).click();
    await expect(page.locator('#import-msg')).toHaveAttribute('data-kind', 'ok');
    expect((await store(page)).days).toEqual(days);
    await expect(page.locator('#activity-line')).toHaveText('8 questions rated on 3 days in the last 26 weeks.');   // tomorrow is not drawn
  });

  test('FM5: Reset clears days, also after a reload', async ({ open }) => {
    const page = await openWith(open, { known: marks([ALL[0]]), days: { [D(-3)]: 2, [D(0)]: 1 } });
    await expect(page.locator('#activity-line')).toHaveText('3 questions rated on 2 days in the last 26 weeks.');
    await page.getByRole('button', { name: 'Reset my progress', exact: true }).click();
    await page.getByRole('button', { name: 'Yes, reset', exact: true }).click();
    for (const reloaded of [false, true]) {
      if (reloaded) await reload(page);
      expect((await store(page)).days ?? {}).toEqual({});
      await expect(page.locator('#activity-line')).toHaveText('No ratings yet in the last 26 weeks.');
      await expect(page.locator('#heatmap .hm-cell:not([data-n="0"])')).toHaveCount(0);
    }
  });

  test('FM6: tab A rates in a quiz; stale tab B marks another question known in Learn; days[today] is 2', async ({ bank: a, secondTab: b }) => {
    const ids = ALL;
    await a.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY, progress({ ...mixOf(ids.slice(0, 5), TODAY_REAL()) })]);
    await reload(a); await reload(b);
    await openById(b, ids[20]);                                                      // B is stale from here
    await a.locator('#mix-start').click();
    await showBtn(a).click();
    await rate(a, 'known').click();
    await expect.poll(async () => (await store(a)).days?.[TODAY_REAL()]).toBe(1);
    await b.locator('.known-btn').click();
    const s = await store(a);
    expect(s.days).toEqual({ [TODAY_REAL()]: 2 });
    expect(Object.keys(s.known).sort()).toEqual([ids[0], ids[20]].sort());
  });

  test('FM7: one rating each from a quiz round, a mock interview and Learn adds 1 each; unmarking in Learn adds nothing', async ({ open }) => {
    const a = ALL;
    const page = await openWith(open, { ...mixOf(a.slice(0, 5)) });
    const days = async () => (await store(page)).days?.[D(0)];
    await page.locator('#mix-start').click();
    await showBtn(page).click();
    await rate(page, 'shaky').click();
    await expect.poll(days).toBe(1);
    await page.getByRole('button', { name: /^End/ }).click();
    await openSetup(page);
    await modeBtn(page, 'mock').click();
    await chip(page, 'Playwright').click();
    await sizeBtn(page, '10').click();
    await startBtn(page).click();
    await page.getByRole('button', { name: 'Show answer Space', exact: true }).click();
    await rate(page, 'known').click();
    await expect.poll(days).toBe(2);
    const sql = bankQ.filter(q => q.file === '04-sql-databases').map(q => q.id);   // Learn ids outside Playwright: the mock round cannot touch them
    await learnKnown(page, sql[0]);
    await expect.poll(days).toBe(3);
    await page.locator('.known-btn').click();                                        // unmark: not a rating
    await expect(page.locator('.known-btn')).toHaveAttribute('aria-pressed', 'false');
    expect(await days()).toBe(3);
    await openById(page, sql[1]);
    await page.locator('.shaky-btn').click();                                        // Shaky in Learn is a rating
    await expect.poll(days).toBe(4);
    await page.locator('.shaky-btn').click();
    await expect(page.locator('.shaky-btn')).toHaveAttribute('aria-pressed', 'false');
    expect(await days()).toBe(4);
  });

  test('FM8: a rating deletes the entry 371 days old and keeps the one 370 days old and one dated tomorrow', async ({ open }) => {
    const page = await openWith(open, { days: { [D(-371)]: 5, [D(-370)]: 7, [D(1)]: 3, [D(-5)]: 2, [D(-400)]: 1 } });
    await learnKnown(page, ALL[0]);
    await expect.poll(async () => (await store(page)).days?.[D(0)]).toBe(1);
    expect((await store(page)).days).toEqual({ [D(-370)]: 7, [D(1)]: 3, [D(-5)]: 2, [D(0)]: 1 });
  });

  // =====================================================================================================
  // Activity heatmap (FM9 to FM13)
  // =====================================================================================================

  const WEEKDAYS: [string, Date][] = [['Monday just after midnight', new Date(2026, 0, 12, 0, 15)], ['Wednesday', new Date(2026, 0, 14, 12, 0)], ['Sunday just before midnight', new Date(2026, 0, 18, 23, 30)]];
  for (const [name, time] of WEEKDAYS) {
    test(`FM9: on ${name} the heatmap draws every day from the Monday 25 weeks back to today, in date order, and nothing after today`, async ({ open }) => {
      const tomorrow = ymd(addDays(time, 1));
      const page = await openWith(open, { known: marks([ALL[0]]), days: { [ymd(time)]: 2, [tomorrow]: 7 } }, {}, time);
      const want = heatDays(time);
      await expect(cells(page)).toHaveCount(want.length);
      expect(await cells(page).evaluateAll(els => els.map(e => e.getAttribute('data-day')))).toEqual(want);
      await expect(cells(page).last()).toHaveAttribute('data-day', ymd(time));
      await expect(cells(page).last()).toHaveAttribute('data-n', '2');
      await expect(cell(page, tomorrow)).toHaveCount(0);
    });
  }

  test('FM9: the heatmap is a grid of 26 Monday-first columns; Activity sits after the Topics and before My cards; the grid is named by the line', async ({ open }) => {
    const time = new Date(2026, 0, 14, 12, 0);                                       // Wednesday: the last column has 3 cells
    const page = await openWith(open, { known: marks([ALL[0]]), days: { [D(-1)]: 3, [D(-9)]: 12 } }, {}, time);
    const pos = await cells(page).evaluateAll(els => els.map(e => { const r = e.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y)]; }));
    const weeks = Math.ceil(pos.length / 7);
    expect(weeks).toBe(26);
    for (let w = 0; w < weeks; w++) {
      const col = pos.slice(w * 7, w * 7 + 7);
      expect(new Set(col.map(c => c[0])).size, `week ${w} sits in one column`).toBe(1);
      col.forEach((c, i) => { if (i) expect(c[1], `week ${w} runs down`).toBeGreaterThan(col[i - 1][1]); });
      if (w) expect(col[0][0], `week ${w} is right of week ${w - 1}`).toBeGreaterThan(pos[(w - 1) * 7][0]);
      expect(col[0][1], `week ${w} starts at the top`).toBe(pos[0][1]);
    }
    expect(pos.length - (weeks - 1) * 7).toBe(3);
    await expect(page.locator('#activity')).toHaveAttribute('aria-label', 'Activity');
    await expect(page.getByRole('region', { name: 'Activity', exact: true }).getByRole('heading', { name: 'Activity', exact: true })).toBeVisible();
    await expect(page.locator('#heatmap')).toHaveAttribute('role', 'img');
    const line = (await page.locator('#activity-line').innerText()).trim();
    expect(line).toBe('15 questions rated on 2 days in the last 26 weeks.');
    await expect(page.locator('#heatmap')).toHaveAccessibleName(line);
    const order = await page.evaluate(() => {
      const el = (s: string) => document.querySelector(s)!;
      const after = (a: Element, b: Element) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
      return [after(el('.toc'), el('#activity')), after(el('#activity'), el('#my-cards'))];
    });
    expect(order).toEqual([true, true]);
  });

  test('FM10: data-level follows the table at the counts 0, 1, 4, 5, 9, 10, 19, 20 and 500', async ({ open }) => {
    const counts = [1, 4, 5, 9, 10, 19, 20, 500];
    const days = Object.fromEntries(counts.map((n, i) => [D(-1 - i), n]));          // D(-10) is left empty: count 0
    const page = await openWith(open, { known: marks([ALL[0]]), days });
    for (const [i, n] of counts.entries()) {
      await expect(cell(page, D(-1 - i)), `count ${n}`).toHaveAttribute('data-n', String(n));
      await expect(cell(page, D(-1 - i)), `count ${n}`).toHaveAttribute('data-level', String(levelOf(n)));
    }
    await expect(cell(page, D(-10))).toHaveAttribute('data-n', '0');
    await expect(cell(page, D(-10))).toHaveAttribute('data-level', '0');
    expect(counts.map(levelOf)).toEqual([1, 1, 2, 2, 3, 3, 4, 4]);                  // the table itself, not the page
  });

  test('FM11: the line sums only drawn days: the day before the first cell and tomorrow are left out; singular forms; none at all', async ({ open }) => {
    const days = heatDays(NOW);
    const before = ymd(addDays(new Date(days[0] + 'T12:00:00'), -1));
    const page = await openWith(open, { known: marks([ALL[0]]), days: { [before]: 50, [days[0]]: 3, [D(-4)]: 2, [D(0)]: 5, [D(1)]: 9 } });
    await expect(page.locator('#activity-line')).toHaveText('10 questions rated on 3 days in the last 26 weeks.');
    await expect(cell(page, before)).toHaveCount(0);
    await reseed(page, { known: marks([ALL[0]]), days: { [before]: 50, [D(-4)]: 1, [D(1)]: 9 } });
    await expect(page.locator('#activity-line')).toHaveText('1 question rated on 1 day in the last 26 weeks.');
    await reseed(page, { known: marks([ALL[0]]), days: { [D(-4)]: 4, [D(-5)]: 1 } });
    await expect(page.locator('#activity-line')).toHaveText('5 questions rated on 2 days in the last 26 weeks.');
    await reseed(page, { known: marks([ALL[0]]), days: { [before]: 50, [D(1)]: 9 } });
    await expect(page.locator('#activity-line')).toHaveText('No ratings yet in the last 26 weeks.');
  });

  test('FM12: a cell\'s title reads for 0, 1 and several ratings, with the long day', async ({ open }) => {
    const page = await openWith(open, { known: marks([ALL[0]]), days: { [D(-1)]: 1, [D(-2)]: 3, [D(-3)]: 500 } });
    const title = (off: number) => cell(page, D(off)).getAttribute('title');
    expect(await title(-1)).toBe(`1 question rated on ${dayText(D(-1))}`);
    expect(await title(-2)).toBe(`3 questions rated on ${dayText(D(-2))}`);
    expect(await title(-3)).toBe(`500 questions rated on ${dayText(D(-3))}`);
    expect(await title(-4)).toBe(`No ratings on ${dayText(D(-4))}`);
    expect(dayText(D(-1))).toBe(longDayOf(addDays(NOW, -1)));
    expect(await title(-1)).toBe('1 question rated on 14 January 2026');
  });

  test.describe('FM129: a US-English browser', () => {
    test.use({ locale: 'en-US' });
    test('FM129: a heatmap title names its day as "D Month YYYY", for a rated day and an empty day', async ({ open }) => {
      const page = await openWith(open, { known: marks([ALL[0]]), days: { [D(-1)]: 1, [D(-2)]: 3 } });
      const title = (off: number) => cell(page, D(off)).getAttribute('title');
      expect(await title(-1)).toBe('1 question rated on 14 January 2026');
      expect(await title(-2)).toBe('3 questions rated on 13 January 2026');
      expect(await title(-4)).toBe('No ratings on 11 January 2026');
    });
  });

  for (const [name, days] of [['an empty history', {}], ['a busy history', Object.fromEntries(Array.from({ length: 60 }, (_, i) => [D(-i), 1 + (i % 25)]))]] as [string, Record<string, number>][]) {
    test(`FM13: with ${name} #activity has no streak, "in a row" or "missed" in its text, titles or labels`, async ({ open }) => {
      const page = await openWith(open, { known: marks([ALL[0]]), days });
      await expect(page.locator('#activity-line')).toBeVisible();
      const all = await page.getByRole('region', { name: 'Activity', exact: true }).evaluate(el => {
        const attrs = [...el.querySelectorAll('[title],[aria-label]')].flatMap(e => [e.getAttribute('title'), e.getAttribute('aria-label')]);
        return [(el as HTMLElement).innerText, el.getAttribute('aria-label'), ...attrs].join('\n');
      });
      expect(all.length).toBeGreaterThan(100);
      expect(all).not.toMatch(/streak|in a row|missed/i);
    });
  }
});

// =====================================================================================================
// 25 Follow-up chains (FM14 to FM19)
// =====================================================================================================
test.describe('Follow-up chains (idea 25)', () => {


  test('FM14: a quiz round shows follow-up 1 only, then one more per press, with the count, until "That\'s every follow-up."', async ({ open }) => {
    expect(CHAIN3, 'three Core Playwright questions with exactly 3 follow-ups').toHaveLength(3);
    const page = await openWith(open, { ...mixOf(C3) });
    await startMix(page);
    await expect(chain(page)).toHaveCount(0);                                        // nothing before the answer shows
    const id = await askedId(page);
    expect(id).toBe(C3[0]);
    await showBtn(page).click();
    await walkChain(page, byId.get(id)!.followUps);
  });

  test('FM15: a mock interview chains the follow-ups the same way', async ({ open }) => {
    const page = await openWith(open, { known: knownExcept(C3) });
    await openSetup(page);
    await modeBtn(page, 'mock').click();
    await chip(page, 'Playwright').click();
    await sizeBtn(page, '10').click();
    await startBtn(page).click();
    await expect(page.getByRole('timer', { name: 'Time on this question', exact: true })).toBeVisible();
    const id = await askedId(page);
    expect(C3).toContain(id);
    await page.getByRole('button', { name: 'Show answer Space', exact: true }).click();
    await walkChain(page, byId.get(id)!.followUps);
    await rate(page, 'known').click();                                               // the rating works at the last step too
    await expect.poll(async () => (await store(page)).known?.[id]).toBe(1);
  });

  test('FM16: Learn and the timed exam show the Follow-up questions fold with every follow-up, and no chain', async ({ open }) => {
    const q = CHAIN3[0];
    const page = await openWith(open, { known: knownExcept([q.id]) });
    await openById(page, q.id);
    const fold = page.locator('#reader details').filter({ has: page.locator('summary', { hasText: 'Follow-up questions' }) });
    await expect(fold).toHaveCount(1);
    await fold.locator('summary').click();
    for (const f of q.followUps) expect(norm(await fold.innerText()), 'Learn').toContain(plain(f.q));
    await expect(page.getByRole('region', { name: 'Follow-up questions', exact: true })).toHaveCount(0);
    await goTo(page, 'home');
    await startExam(page);
    await showBtn(page).click();
    const examFold = page.locator('#quiz details').filter({ has: page.locator('summary', { hasText: 'Follow-up questions' }) });
    await expect(examFold).toHaveCount(1);
    await examFold.locator('summary').click();
    for (const f of q.followUps) expect(norm(await examFold.innerText()), 'exam').toContain(plain(f.q));
    await expect(page.getByRole('region', { name: 'Follow-up questions', exact: true })).toHaveCount(0);
    await expect(page.locator('#fu-count')).toHaveCount(0);
  });

  test('FM17: an editor on the card keeps its typed text and its Run output, and is not redrawn, when a follow-up answer shows', async ({ bank: page }) => {
    const id = 'q1019';                                                              // a TypeScript task: starter editor, Run, 3 follow-ups
    expect(byId.get(id)!.followUps).toHaveLength(3);
    await page.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY, progress({ ...mixOf([id], TODAY_REAL()) })]);
    await reload(page);
    await startMix(page);
    await showBtn(page).click();
    await upgraded(page);
    await editor(page).click();
    await page.keyboard.press('Control+End');
    await page.keyboard.type('\n// p8-marker');
    await expect(editor(page)).toContainText('// p8-marker');
    await runBtn(page).click();
    await waitDone(out(page));
    const outBefore = await out(page).innerText();
    await editor(page).evaluate(el => { (window as unknown as { __ed: Element }).__ed = el; });
    await expect(page.locator('#fu-count')).toHaveText('Follow-up 1 of 3');
    await showFu(page).click();
    await expect(page.locator('#fu-count')).toHaveText('Follow-up 2 of 3');
    expect(await page.evaluate(() => (window as unknown as { __ed: Element }).__ed.isConnected), 'the editor was not redrawn').toBe(true);
    await expect(editor(page)).toContainText('// p8-marker');
    await expect(out(page)).toHaveText(outBefore, { useInnerText: true });
    await showFu(page).click();
    await expect(editor(page)).toContainText('// p8-marker');
    await expect(out(page)).toHaveText(outBefore, { useInnerText: true });
  });

  test('FM18: rating works at every step, the next question starts at step 1, nothing about the chain is saved', async ({ open }) => {
    const page = await openWith(open, { ...mixOf(C3) });
    await startMix(page);
    await showBtn(page).click();
    const raw = await rawStore(page);
    await showFu(page).click();                                                      // step 2 of question 1
    await expect(page.locator('#fu-count')).toHaveText('Follow-up 2 of 3');
    expect(await rawStore(page), 'pressing Show follow-up answer saves nothing').toBe(raw);
    await rate(page, 'known').click();
    await expect.poll(async () => (await store(page)).known?.[C3[0]]).toBe(1);
    await expect(showBtn(page)).toBeVisible();                                       // question 2, answer not shown yet
    await showBtn(page).click();
    await expect(page.locator('#fu-count')).toHaveText('Follow-up 1 of 3');
    await expect(chain(page).locator('.fu-step')).toHaveCount(1);
    for (let i = 0; i < 3; i++) await showFu(page).click();
    await expect(page.locator('#fu-done')).toBeVisible();
    await rate(page, 'missed').click();                                              // rating at the last step
    await expect.poll(async () => (await store(page)).missed?.[C3[1]]).toBe(1);
    await showBtn(page).click();
    await expect(page.locator('#fu-count')).toHaveText('Follow-up 1 of 3');
    await expect(page.locator('#fu-done')).toHaveCount(0);
    await showFu(page).click();
    await press(page, '2');                                                          // the rating keys are the only keys
    await expect.poll(async () => (await store(page)).shaky?.[C3[2]]).toBe(1);
    await expect(page.locator('.summary')).toBeVisible();
  });

  test('FM19: a question with no follow-ups has no chain and no fold; the next question with follow-ups has a chain', async ({ open }) => {
    expect(NO_FU.followUps).toHaveLength(0);
    const page = await openWith(open, { ...mixOf([NO_FU.id, C3[0]]) });
    await startMix(page);
    expect(await askedId(page)).toBe(NO_FU.id);
    await showBtn(page).click();
    await expect(page.locator('#quiz .rate')).toBeVisible();
    await expect(chain(page)).toHaveCount(0);
    await expect(page.locator('#fu-count')).toHaveCount(0);
    await expect(page.locator('#quiz summary').filter({ hasText: 'Follow-up questions' })).toHaveCount(0);
    await rate(page, 'shaky').click();
    await showBtn(page).click();
    await expect(chain(page)).toHaveCount(1);
    await expect(page.locator('#fu-count')).toHaveText('Follow-up 1 of 3');
  });
});

// =====================================================================================================
// 26 Timed exam (FM20 to FM30)
// =====================================================================================================
test.describe('Timed exam (idea 26)', () => {

  const CORE_PW = bankQ.filter(q => q.file === '01-playwright' && q.tier === 'Core');
  const EXAM3 = C3;                                                                  // an exam of exactly these three questions
  // A clocked page that stays still until the test moves it; the exam pool is the not-known questions of the progress.
  async function pausedPage(open: (o?: import('./fixtures').OpenOpts) => Promise<Page>, p: Record<string, unknown>) {
    const page = await open({ time: NOW, seed: seedWith(p) });
    await page.clock.pauseAt(new Date(NOW.getTime() + 3_600_000));
    return page;
  }
  const examOf = (ids: string[], extra: Record<string, unknown> = {}) => ({ known: knownExcept(ids), ...extra });

  test('FM20: setup has the four modes in order, 30 min pressed, the same choices as Quiz, and the start text with N and M', async ({ open }) => {
    const page = await open({ time: NOW });
    await openSetup(page);
    const modes = setupRoot(page).getByRole('group', { name: 'Mode', exact: true }).getByRole('button');
    await expect(modes).toHaveText(['Quiz', 'Mock interview', 'Timed exam', 'Live-coding rehearsal']);
    await expect(page.getByRole('button', { name: 'Timed exam', exact: true })).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByRole('button', { name: '30 min', exact: true })).toHaveCount(0);                        // the time limit belongs to Timed exam only
    await page.getByRole('button', { name: 'Timed exam', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Timed exam', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(modeBtn(page, 'quiz')).toHaveAttribute('aria-pressed', 'false');
    await expect(setupRoot(page)).toContainText('Time limit');
    await expect(page.locator('#tx-min-15, #tx-min-30, #tx-min-60')).toHaveText(['15 min', '30 min', '60 min']);
    for (const [m, on] of [[15, 'false'], [30, 'true'], [60, 'false']] as const) await expect(page.locator(`#tx-min-${m}`)).toHaveAttribute('aria-pressed', on);
    await expect(setupRoot(page).getByRole('group', { name: 'Pick topics by', exact: true })).toBeVisible();
    await expect(skipKnown(page)).toBeChecked();
    const core = bankQ.filter(q => q.tier === 'Core').length;
    await expect(startBtn(page)).toHaveText('Start timed exam (20 questions, 30 min)');
    await sizeBtn(page, 'All').click();
    await expect(startBtn(page)).toHaveText(`Start timed exam (${core} questions, 30 min)`);
    await expect(setupRoot(page)).toContainText(`${core} match these settings`);
    await page.getByRole('button', { name: '15 min', exact: true }).click();
    await expect(page.getByRole('button', { name: '15 min', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: '30 min', exact: true })).toHaveAttribute('aria-pressed', 'false');
    await expect(startBtn(page)).toHaveText(`Start timed exam (${core} questions, 15 min)`);
    await chip(page, 'Playwright').click();
    await expect(startBtn(page)).toHaveText(`Start timed exam (${CORE_PW.length} questions, 15 min)`);
    await tierBtn(page, 'std').click();
    await expect(startBtn(page)).toHaveText(`Start timed exam (${bankQ.filter(q => q.file === '01-playwright' && q.tier !== 'Niche').length} questions, 15 min)`);
    await modeBtn(page, 'quiz').click();                                             // the same N a quiz would get
    await expect(startBtn(page)).toHaveText(`Start ${bankQ.filter(q => q.file === '01-playwright' && q.tier !== 'Niche').length} questions`);
  });

  test('FM20: the time limit lives in memory only: nothing is saved and a reload brings back 30 min', async ({ open }) => {
    const page = await open({ time: NOW });
    await openSetup(page);
    await page.getByRole('button', { name: 'Timed exam', exact: true }).click();
    const before = await rawStore(page);
    await page.getByRole('button', { name: '60 min', exact: true }).click();
    await expect(page.getByRole('button', { name: '60 min', exact: true })).toHaveAttribute('aria-pressed', 'true');
    expect(await rawStore(page)).toBe(before);
    await reload(page);
    await openSetup(page);
    await page.getByRole('button', { name: 'Timed exam', exact: true }).click();
    await expect(page.getByRole('button', { name: '30 min', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: '60 min', exact: true })).toHaveAttribute('aria-pressed', 'false');
  });

  test('FM20: the start button is disabled when no question matches', async ({ open }) => {
    const page = await openWith(open, { known: knownExcept([]) });
    await openSetup(page);
    await page.getByRole('button', { name: 'Timed exam', exact: true }).click();
    await expect(page.locator('#start-btn')).toBeDisabled();
    await expect(setupRoot(page)).toContainText('0 match these settings');
    await skipKnown(page).uncheck();
    await expect(page.locator('#start-btn')).toBeEnabled();
  });

  for (const minutes of [15, 30, 60] as const) {
    test(`FM21: a ${minutes} min exam shows ${minutes}:00 at the start and counts down from the clock, rounded up`, async ({ open }) => {
      const page = await pausedPage(open, examOf(EXAM3));
      await startExam(page, { minutes });
      await expect(clockText(page)).toHaveAttribute('role', 'timer');
      await expect(clockText(page)).toHaveText(`${minutes}:00`);
      await page.clock.runFor(500);
      await expect(clockText(page), 'half a second used: the time left rounds up').toHaveText(`${minutes}:00`);
      await page.clock.runFor(1_000);
      await expect(clockText(page)).toHaveText(`${minutes - 1}:59`);
      await page.clock.runFor(59_000);
      await expect(clockText(page)).toHaveText(`${minutes - 1}:00`);
    });
  }

  test('FM21: a jump of the clock is shown at once: the display is computed from the clock time, not counted in ticks', async ({ open }) => {
    const page = await pausedPage(open, examOf(EXAM3));
    await startExam(page);
    await page.clock.fastForward(5 * 60_000);
    await page.clock.runFor(1_500);
    await expect(clockText(page)).toHaveText('24:59');
  });

  test('FM21: in the last second the clock reads 0:01; at 30 minutes the exam ends without asking and saves its ratings', async ({ open }) => {
    const page = await pausedPage(open, examOf(EXAM3));
    await startExam(page);
    const order = await examOrder(page, EXAM3.map(candOf));
    await rateAt(page, 1, 'known');
    await page.clock.runFor(1_799_500);
    await expect(clockText(page)).toHaveText('0:01');
    await page.clock.runFor(499);
    await expect(clockText(page), 'the last millisecond still reads 0:01').toHaveText('0:01');
    await expect(page.locator('#tx-summary')).toHaveCount(0);
    await page.clock.runFor(1_000);
    await expect(page.locator('#tx-summary')).toBeVisible();
    await expect(page.locator('#tx-ask')).toHaveCount(0);
    await expect(page.locator('#tx-time')).toHaveText('Time used: 30:00 of 30 min');
    const s = await store(page);
    expect(within(s.known, EXAM3)).toEqual([order[0]]);
    expect(within(s.missed, EXAM3).concat(within(s.shaky, EXAM3))).toEqual([]);
    expect(s.days[D(0)]).toBe(1);
  });

  test('FM21: the exam clock does not move on a hidden or slow page: time past the limit ends the exam on the next tick', async ({ open }) => {
    const page = await pausedPage(open, examOf(EXAM3));
    await startExam(page, { minutes: 15 });
    await page.clock.fastForward(40 * 60_000);
    await page.clock.runFor(1_000);
    await expect(page.locator('#tx-summary')).toBeVisible();
    await expect(page.locator('#tx-time')).toHaveText('Time used: 15:00 of 15 min');
  });

  test('FM22: the map names and marks follow ratings and moves; the next unrated question shows, counting on and wrapping; all rated shows #tx-done', async ({ open }) => {
    const ids = CORE_PW.slice(0, 5).map(q => q.id);
    const page = await pausedPage(open, examOf(ids));
    await startExam(page);
    const names = ['not rated', 'not rated', 'not rated', 'not rated', 'not rated'];
    await expect(page.getByRole('navigation', { name: 'Question map', exact: true })).toHaveAttribute('id', 'tx-map');
    await expect(page.locator('#tx-map button')).toHaveText(['1', '2', '3', '4', '5']);
    await expectMap(page, names, 1);
    await expect(page.getByRole('button', { name: 'Previous', exact: true })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Next', exact: true })).toBeEnabled();
    await expect(rate(page, 'known')).toHaveCount(0);                               // no rating before the answer shows
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expectMap(page, names, 2);
    await expect(page.getByRole('button', { name: 'Previous', exact: true })).toBeEnabled();
    await page.getByRole('button', { name: 'Previous', exact: true }).click();
    await expectMap(page, names, 1);
    await press(page, 'Space');                                                      // Space shows the answer
    await expect(showBtn(page)).toBeHidden();
    await press(page, '3');                                                          // key 3 rates Knew it
    names[0] = 'Knew it';
    await expectMap(page, names, 2);                                                 // counting on from 1
    await expect(showBtn(page)).toBeVisible();
    await mapBtn(page, 4).click();
    await expectMap(page, names, 4);
    await showBtn(page).click();
    await rate(page, 'shaky').click();
    names[3] = 'Shaky';
    await expectMap(page, names, 5);                                                 // counting on from 4, not the first unrated (2)
    await expect(page.getByRole('button', { name: 'Next', exact: true })).toBeDisabled();
    await showBtn(page).click();
    await rate(page, 'missed').click();
    names[4] = "Didn't know";
    await expectMap(page, names, 2);                                                 // wrapped to the start
    await expect(page.locator('#tx-done')).toHaveCount(0);
    await showBtn(page).click();
    await rate(page, 'known').click();
    names[1] = 'Knew it';
    await expectMap(page, names, 3);
    await showBtn(page).click();
    await rate(page, 'shaky').click();
    names[2] = 'Shaky';
    await expectMap(page, names, 3);                                                 // every question has a rating: the rated one stays
    await expect(page.locator('#tx-done')).toHaveText('Every question is rated. Finish when you are ready.');
    await expect(rate(page, 'shaky')).toHaveAttribute('aria-pressed', 'true');
    await mapBtn(page, 1).click();                                                   // an answer stays shown when the learner comes back
    await expect(showBtn(page)).toBeHidden();
    await expect(rate(page, 'known')).toHaveAttribute('aria-pressed', 'true');
    await expect(rate(page, 'shaky')).toHaveAttribute('aria-pressed', 'false');
    await expect(rate(page, 'missed')).toHaveAttribute('aria-pressed', 'false');
    await expectMap(page, names, 1);
  });

  test('FM23: a rating changed several times counts once when the exam ends, as the last rating', async ({ open }) => {
    const page = await pausedPage(open, examOf(EXAM3));
    await startExam(page);
    const order = await examOrder(page, EXAM3.map(candOf));
    for (const how of ['missed', 'shaky', 'known', 'missed', 'known'] as const) await rateAt(page, 1, how);
    for (const how of ['missed', 'known', 'missed'] as const) await rateAt(page, 2, how);
    await mapBtn(page, 1).click();
    await expect(rate(page, 'known')).toHaveAttribute('aria-pressed', 'true');
    await expect(rate(page, 'missed')).toHaveAttribute('aria-pressed', 'false');
    await expect(rate(page, 'shaky')).toHaveAttribute('aria-pressed', 'false');
    await expectMap(page, ['Knew it', "Didn't know", 'not rated'], 1);
    await txFinish(page).click();
    await expect(page.locator('#tx-ask')).toContainText('1 question has no rating. Finish anyway?');
    await page.getByRole('button', { name: 'Yes, finish', exact: true }).click();
    await expect(page.locator('#tx-summary')).toBeVisible();
    const s = await store(page);
    expect(within(s.known, EXAM3)).toEqual([order[0]]);
    expect(s.srs[order[0]].box).toBe(1);
    expect(s.srs[order[0]].last).toBe(D(0));
    expect(s.fails?.[order[0]]).toBeUndefined();
    expect(within(s.missed, EXAM3)).toEqual([order[1]]);
    expect(within(s.shaky, EXAM3)).toEqual([]);
    expect(s.srs[order[1]].box).toBe(0);
    expect(s.fails[order[1]], 'Didn\'t know, Knew it, Didn\'t know counts one miss').toBe(1);
    expect(s.srs[order[2]]).toBeUndefined();
    expect(s.days).toEqual({ [D(0)]: 2 });
  });

  // ---- scores and the per-topic table (FM24, FM30): nine questions in four topics, one rating missing in two of them ----
  const pick = (file: string, n: number) => bankQ.filter(q => q.file === file && q.tier === 'Core').slice(0, n).map(q => q.id);
  const PW = pick('01-playwright', 3), API = pick('03-api', 2), SQL = pick('04-sql-databases', 2);
  const PLAN: [string, 'known' | 'shaky' | 'missed' | null][] = [
    [PW[0], 'known'], [PW[1], 'shaky'], [PW[2], null], [SQL[0], 'known'], [SQL[1], 'missed'], [API[0], 'known'], [API[1], 'shaky'], ['u001', 'known'], ['u002', null],
  ];
  const examCards = { u001: card('Zebra card?', 'stripes'), u002: card('Yak card?', 'wool') };
  const exam9 = () => examOf([...PW, ...API, ...SQL], { cards: examCards });
  const cands9: Cand[] = [...[...PW, ...API, ...SQL].map(candOf), { id: 'u001', text: 'Zebra card?' }, { id: 'u002', text: 'Yak card?' }];
  const fileOf = (id: string) => (id.startsWith('u') ? 'my-cards' : byId.get(id)!.file);
  async function playExam9(page: Page, plan: typeof PLAN) {
    await startExam(page);
    const order = await examOrder(page, cands9);
    expect([...order].sort()).toEqual(plan.map(p => p[0]).sort());
    for (const [id, how] of plan) if (how) await rateAt(page, order.indexOf(id) + 1, how);
    return order;
  }

  test('FM24: unrated questions are not saved and count as not known; the score, time and per-topic table follow the rules', async ({ open }) => {
    const page = await pausedPage(open, exam9());
    const names = await topicNames(page);
    const nameOf = (file: string) => (file === 'my-cards' ? 'My cards' : names[FILES.indexOf(file)]);
    await playExam9(page, PLAN);
    await page.clock.runFor(125_000);
    await txFinish(page).click();
    await expect(page.locator('#tx-ask')).toContainText('2 questions have no rating. Finish anyway?');
    await page.getByRole('button', { name: 'Yes, finish', exact: true }).click();
    await expect(page.locator('#tx-summary')).toBeVisible();
    const K = PLAN.filter(p => p[1] === 'known').length, N = PLAN.length;
    expect([K, N, Math.round(100 * K / N)]).toEqual([4, 9, 44]);
    await expect(page.locator('#tx-score')).toHaveText('Score: 4 of 9 (44%)');
    await expect(page.locator('#tx-time')).toHaveText('Time used: 2:05 of 30 min');
    const topics = [...new Set(PLAN.map(p => fileOf(p[0])))].map(file => {
      const rows = PLAN.filter(p => fileOf(p[0]) === file), n = (h: string | null) => rows.filter(p => p[1] === h).length;
      return { file, row: [nameOf(file), String(n('known')), String(n('shaky')), String(n('missed')), String(n(null)), `${Math.round(100 * n('known') / rows.length)}%`] };
    });
    const rank = (f: string) => (f === 'my-cards' ? 99 : FILES.indexOf(f));
    topics.sort((a, b) => parseInt(a.row[5]) - parseInt(b.row[5]) || rank(a.file) - rank(b.file));
    expect(topics.map(t => t.row[5])).toEqual(['33%', '50%', '50%', '50%']);
    expect(topics.map(t => t.file)).toEqual(['01-playwright', '03-api', '04-sql-databases', 'my-cards']);   // ties in topic order, My cards last
    const rows = (await tableOf(page, '#tx-topics')).map(r => r.map(c => c.replace(/’/g, "'")));
    expect(rows).toEqual([['Topic', 'Knew it', 'Shaky', "Didn't know", 'Not rated', 'Score'], ...topics.map(t => t.row)]);
    const s = await store(page);
    const idsOf = (h: string) => PLAN.filter(p => p[1] === h).map(p => p[0]).sort();
    const all9 = PLAN.map(p => p[0]);
    expect(within(s.known, all9)).toEqual(idsOf('known'));
    expect(within(s.shaky, all9)).toEqual(idsOf('shaky'));
    expect(within(s.missed, all9)).toEqual(idsOf('missed'));
    for (const id of [PW[2], 'u002']) expect(s.srs[id], `${id} was not rated`).toBeUndefined();
    expect(s.days).toEqual({ [D(0)]: 7 });
  });

  test('FM25: Finish with unrated questions asks; Cancel keeps the exam and its ratings; Yes ends it', async ({ open }) => {
    const ids = CORE_PW.slice(0, 4).map(q => q.id);
    const page = await pausedPage(open, examOf(ids));
    await startExam(page);
    await rateAt(page, 1, 'known');
    await rateAt(page, 2, 'shaky');
    const before = await rawStore(page);
    await expect(page.locator('#tx-ask')).toHaveCount(0);
    await txFinish(page).click();
    await expect(page.locator('#tx-ask')).toContainText('2 questions have no rating. Finish anyway?');
    await expect(page.locator('#tx-yes')).toHaveText('Yes, finish');
    await expect(page.locator('#tx-no')).toHaveText('Cancel');
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    // Spec gap: "Cancel hides the question" is read as hiding the #tx-ask prompt.
    await expect(page.locator('#tx-ask')).toBeHidden();
    await expect(page.locator('#tx-summary')).toHaveCount(0);
    await expect(clockText(page)).toBeVisible();
    await expectMap(page, ['Knew it', 'Shaky', 'not rated', 'not rated'], await mapCurrent(page).then(c => c.indexOf('true') + 1));
    expect(await rawStore(page), 'Cancel saves nothing').toBe(before);
    await rateAt(page, 3, 'missed');
    await txFinish(page).click();
    await expect(page.locator('#tx-ask')).toContainText('1 question has no rating. Finish anyway?');
    await page.getByRole('button', { name: 'Yes, finish', exact: true }).click();
    await expect(page.locator('#tx-summary')).toBeVisible();
    await expect(page.locator('#tx-ask')).toBeHidden();
    const s = await store(page);
    expect([within(s.known, ids).length, within(s.shaky, ids).length, within(s.missed, ids).length]).toEqual([1, 1, 1]);
    expect(s.days).toEqual({ [D(0)]: 3 });
  });

  for (const [how, leave] of [['the logo', (p: Page) => p.getByRole('button', { name: 'QA Interview Bank', exact: true }).click()], ['the Review tab', (p: Page) => p.locator('#tab-review').click()], ['go()', (p: Page) => goTo(p, 'home')]] as const) {
    test(`FM26: leaving the exam by ${how} saves the ratings so far and shows no summary, now or on the Quiz tab`, async ({ open }) => {
      const page = await pausedPage(open, examOf(EXAM3));
      await startExam(page);
      await rateAt(page, 1, 'known');
      await rateAt(page, 2, 'missed');
      expect(within((await store(page)).known, EXAM3)).toEqual([]);                    // still nothing saved
      await leave(page);
      await expect(clockText(page)).toBeHidden();
      await expect(page.locator('#tx-summary')).toHaveCount(0);
      const s = await store(page);
      expect(within(s.known, EXAM3)).toHaveLength(1);
      expect(within(s.missed, EXAM3)).toHaveLength(1);
      expect(s.days).toEqual({ [D(0)]: 2 });
      await page.locator('#tab-quiz').click();
      await expect(page.locator('#mode-quiz')).toBeVisible();
      await expect(page.locator('#tx-summary')).toHaveCount(0);
      await expect(clockText(page)).toBeHidden();
      const after = await rawStore(page);
      await page.clock.runFor(31 * 60_000);                                          // the old exam has no clock left to end it again
      expect(await rawStore(page)).toBe(after);
      await expect(page.locator('#tx-summary')).toHaveCount(0);
    });
  }

  test('FM27: nothing is saved before the end, and a reload mid-exam saves nothing and ends the exam', async ({ open }) => {
    const page = await openWith(open, examOf(EXAM3));
    const before = await rawStore(page);
    await startExam(page);
    await rateAt(page, 1, 'known');
    await rateAt(page, 2, 'shaky');
    expect(await rawStore(page)).toBe(before);
    await reload(page);
    expect(await rawStore(page)).toBe(before);
    await expect(clockText(page)).toHaveCount(0);
    await expect(page.locator('#tx-summary')).toHaveCount(0);
    await openSetup(page);
    await expect(page.getByRole('button', { name: 'Timed exam', exact: true })).toBeVisible();
  });

  test('FM28: the exam has no confidence group and no leech banner, even on a question missed three times', async ({ open }) => {
    const id = C3[0];
    const page = await pausedPage(open, examOf([id], { missed: marks([id]), fails: { [id]: 3 }, sure: marks([id]) }));
    await openById(page, id);
    await expect(page.locator('#reader .leech'), 'the seed makes a leech in Learn').toBeVisible();
    await goTo(page, 'home');
    await startExam(page);
    await expect(page.getByText('How sure are you?')).toHaveCount(0);
    await expect(page.getByRole('group', { name: 'How sure are you?', exact: true })).toHaveCount(0);
    await expect(page.locator('#quiz .leech')).toHaveCount(0);  // Learn's hidden reader keeps its own banner; the exam lives in #quiz
    await expect(showBtn(page)).toBeVisible();
    await showBtn(page).click();
    await expect(rate(page, 'known')).toBeVisible();
    await expect(page.locator('#quiz .leech')).toHaveCount(0);
    await expect(page.locator('#conf-said')).toHaveCount(0);
    await expect(page.locator('#quiz summary').filter({ hasText: 'Follow-up questions' })).toHaveCount(1);
  });

  test('FM29: stale tab B finishes an exam rating one question while tab A rated the other in a quiz; storage holds both ratings', async ({ bank: a, secondTab: b }) => {
    const two = CORE_PW.slice(0, 2).map(q => q.id);
    await a.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY, progress(examOf(two))]);
    await reload(a); await reload(b);
    await startExam(b);                                                              // B's exam holds both questions, unrated
    const order = await examOrder(b, two.map(candOf));
    await openSetup(a);
    await sizeBtn(a, 'All').click();
    await startBtn(a).click();
    const x = await askedId(a);
    await showBtn(a).click();
    await rate(a, 'known').click();
    await expect.poll(async () => within((await store(a)).known, two)).toEqual([x]);
    const y = two.find(i => i !== x)!;
    await rateAt(b, order.indexOf(y) + 1, 'known');
    await txFinish(b).click();
    await b.getByRole('button', { name: 'Yes, finish', exact: true }).click();
    await expect(b.locator('#tx-summary')).toBeVisible();
    const s = await store(a);
    expect(within(s.known, two)).toEqual([...two].sort());
    expect(s.days).toEqual({ [TODAY_REAL()]: 2 });
  });

  test('FM30: Practise the W to work on starts a quiz round of exactly the shaky, missed and unrated questions', async ({ open }) => {
    const page = await pausedPage(open, exam9());
    await playExam9(page, PLAN);
    await txFinish(page).click();
    await page.getByRole('button', { name: 'Yes, finish', exact: true }).click();
    const work = PLAN.filter(p => p[1] !== 'known').map(p => p[0]);
    expect(work).toHaveLength(5);
    await expect(page.locator('#tx-again')).toHaveText('Practise the 5 to work on');
    await page.locator('#tx-again').click();
    await expect(page.locator('#quiz .qtop')).toContainText('1 / 5');
    const asked = await playRound(page, 'shaky');
    expect([...asked].sort()).toEqual([...work].sort());
  });

  test('FM30: with every question Knew it there is no #tx-again; New exam returns to the setup in Timed exam mode', async ({ open }) => {
    const page = await pausedPage(open, examOf(EXAM3));
    await startExam(page);
    for (const k of [1, 2, 3]) await rateAt(page, k, 'known');
    await expect(page.locator('#tx-done')).toBeVisible();
    await txFinish(page).click();
    await expect(page.locator('#tx-ask')).toHaveCount(0);
    await expect(page.locator('#tx-summary')).toBeVisible();
    await expect(page.locator('#tx-score')).toHaveText('Score: 3 of 3 (100%)');
    await expect(page.locator('#tx-again')).toHaveCount(0);
    await page.getByRole('button', { name: 'New exam', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Timed exam', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: '30 min', exact: true })).toBeVisible();
  });
});

// =====================================================================================================
// 27 Readiness per topic (FM31 to FM34)
// =====================================================================================================
test.describe('Readiness per topic (idea 27)', () => {

  type Row = { file: string; idx: number; S: number; R: number; V: number; P: number };
  function readiness(p: Prog, today = D(0)): Row[] {
    return FILES.map((file, idx) => {
      const ids = sc(file);
      const due = (i: string) => !!p.srs[i] && (p.srs[i] as { due: string }).due <= today;
      const R = ids.filter(i => p.known[i] && !due(i)).length, V = ids.filter(i => p.known[i] || p.shaky[i] || p.missed[i] || p.srs[i]).length;
      return { file, idx, S: ids.length, R, V, P: Math.floor(100 * R / ids.length) };
    }).sort((a, b) => a.P - b.P || a.V - b.V || a.idx - b.idx);
  }
  const readyRow = (p: Page, name: string) => p.locator('.ready-row').filter({ has: p.locator('.ready-name', { hasText: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\&]/g, '\\$&')}$`) }) });

  test('FM31: each readiness row reads P% ready, its bar label and its place as the counts from topics/ say; own cards add no row', async ({ open }) => {
    const prog = readyProgress();
    const page = await openWith(open, { ...prog, cards: { u001: card('My card?', 'a') }, known: { ...prog.known, u001: 1 } });
    const want = readiness({ ...prog, known: { ...prog.known, u001: 1 } });
    expect(want.some(r => r.P !== Math.round(100 * r.R / r.S)), 'the seed tells floor from round').toBe(true);
    const names = await topicNames(page);
    await expect(page.locator('#ready')).toHaveAttribute('aria-label', 'Readiness');
    await expect(page.getByRole('region', { name: 'Readiness', exact: true }).getByRole('heading', { name: 'Readiness', exact: true })).toBeVisible();
    await expect(page.locator('#ready-intro')).toHaveText("Ready means known and not yet due again, counted over each topic's Core and Standard questions.");
    const rows = page.locator('.ready-row');
    await expect(rows).toHaveCount(12);
    for (const [i, r] of want.entries()) {
      await expect(rows.nth(i).locator('.ready-name'), `row ${i}`).toHaveText(names[r.idx]);
      await expect(rows.nth(i).locator('.ready-pct'), names[r.idx]).toHaveText(r.V ? `${r.P}% ready` : 'Not started');
      await expect(rows.nth(i).locator('.ready-bar'), names[r.idx]).toHaveAttribute('role', 'img');
      await expect(rows.nth(i).locator('.ready-bar'), names[r.idx]).toHaveAttribute('aria-label', `${r.R} of ${r.S} ready`);
    }
    const order = await page.evaluate(() => {
      const el = (s: string) => document.querySelector(s)!;
      const after = (a: Element, b: Element) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
      return [after(el('#plan'), el('#ready')), after(el('#ready'), el('.toc')), el('#today').nextElementSibling!.id, document.querySelector('#home button')!.id];
    });
    expect(order).toEqual([true, true, 'plan', 'mix-start']);
  });

  test('FM32: a known question due today is not ready; known and due tomorrow is ready; known with no review entry is ready', async ({ open }) => {
    const api = sc('03-api');
    // extra known questions with no review entry, so the ready share floors and rounds differently whatever the topic size
    const extra = [0, 1, 2, 3].find(e => Math.floor(100 * (3 + e) / api.length) !== Math.round(100 * (3 + e) / api.length))!;
    const ready = 3 + extra;
    const known = marks(api.slice(0, 6 + extra));
    const srs = { [api[0]]: entry(1, 0), [api[1]]: entry(1, 0), [api[2]]: entry(1, -1), [api[3]]: entry(1, 1), [api[4]]: entry(1, 1) };
    const page = await openWith(open, { known, srs });
    const names = await topicNames(page);
    const row = readyRow(page, names[2]);
    await expect(row.locator('.ready-bar')).toHaveAttribute('aria-label', `${ready} of ${api.length} ready`);
    await expect(row.locator('.ready-pct')).toHaveText(`${Math.floor(100 * ready / api.length)}% ready`);
    await page.clock.setSystemTime(new Date(NOW.getTime() + 24 * 3600_000));          // tomorrow: the two due tomorrow are now due, those with no entry stay ready
    await goTo(page, 'review');
    await goTo(page, 'home');
    await expect(readyRow(page, names[2]).locator('.ready-bar')).toHaveAttribute('aria-label', `${ready - 2} of ${api.length} ready`);
  });

  test('FM33: a topic with nothing seen reads Not started; among equal readiness fewer seen comes first, then topic order', async ({ open }) => {
    const prog = readyProgress();
    const page = await openWith(open, prog);
    const names = await topicNames(page);
    // 0 % ready: Not started (ts, ci, agile: V 0, topic order), then testing (V 3), sql (V 4), mobile (V 9: nine due today)
    const first = [1, 6, 10, 4, 3, 8];
    await expect(page.locator('.ready-row .ready-name').filter({ hasText: /./ })).toHaveCount(12);
    const got = await page.locator('.ready-row .ready-name').allInnerTexts();
    expect(got.slice(0, 6)).toEqual(first.map(i => names[i]));
    const pct = await page.locator('.ready-row .ready-pct').allInnerTexts();
    expect(pct.slice(0, 6)).toEqual(['Not started', 'Not started', 'Not started', '0% ready', '0% ready', '0% ready']);
    expect(got.at(-1)).toBe(names[7]);                                               // fully ready: last
    await expect(readyRow(page, names[1]).locator('.ready-pct')).toHaveText('Not started');   // a Niche mark alone is not "started"
  });

  test('FM34: Practise starts a round of at most 20 not-ready scope questions, due ones first; it is disabled when every question is ready', async ({ open }) => {
    const pw = sc('01-playwright'), ai = sc('08-ai-testing-and-tools');
    const ready = pw.slice(0, 3), due = [pw[103], pw[101], pw[100], pw[104], pw[102]];
    const srs = Object.fromEntries(due.map((i, k) => [i, entry(1, [-20, -9, -5, -3, -1][k])]));
    const page = await openWith(open, { known: marks([...ready, ...ai]), shaky: marks(due), srs });
    const names = await topicNames(page);
    const rest = pw.filter(i => !ready.includes(i) && !due.includes(i));
    const want = [...due, ...rest.slice(0, 15)];
    await expect(page.getByRole('button', { name: `Practise ${names[0]}`, exact: true })).toBeEnabled();
    await expect(page.getByRole('button', { name: `Practise ${names[7]}`, exact: true })).toBeDisabled();
    await page.getByRole('button', { name: `Practise ${names[0]}`, exact: true }).click();
    await expect(page.locator('#quiz .qtop')).toContainText('1 / 20');
    const asked = await playRound(page, 'shaky');
    expect(asked).toHaveLength(20);
    expect([...asked].sort()).toEqual([...want].sort());
  });

  test('FM34: a topic with fewer than 20 questions to work on gets a round of exactly those', async ({ open }) => {
    const mobile = sc('09-mobile'), seen = mobile.slice(0, mobile.length - 3);
    const page = await openWith(open, { known: marks(seen) });
    const names = await topicNames(page);
    await page.getByRole('button', { name: `Practise ${names[8]}`, exact: true }).click();
    await expect(page.locator('#quiz .qtop')).toContainText('1 / 3');
    expect([...(await playRound(page, 'known'))].sort()).toEqual(mobile.slice(-3).sort());
  });
});

// =====================================================================================================
// 29 Search across all topics (FM35 to FM42)
// =====================================================================================================
test.describe('Search across all topics (idea 29)', () => {

  const pwC = bankQ.filter(q => q.file === '01-playwright' && q.tier === 'Core').map(q => q.id);
  const pwS = bankQ.filter(q => q.file === '01-playwright' && q.tier === 'Standard').map(q => q.id);
  const apiOf = (t: PQ['tier']) => bankQ.filter(q => q.file === '03-api' && q.tier === t).map(q => q.id);
  const [cp, sp, ca, sa, an] = [pwC, pwS, apiOf('Core'), apiOf('Standard'), apiOf('Niche')];
  const SEARCH_SEED = {
    shaky: marks([cp[0], cp[1], cp[2], sp[0], sp[1], ca[0], ca[1], an[0], 'u001']),
    known: marks([cp[3], cp[4], sp[2], ca[2], 'u002']),
    missed: marks([sa[0], sa[1]]),
    srs: { [cp[3]]: entry(1, 0), [sp[2]]: entry(1, 1), [ca[2]]: entry(1, -2), [sa[0]]: entry(0, -1), [ca[3]]: entry(0, 5) },   // ca[3]: seen by a review entry alone
    notes: { [cp[0]]: 'note one', [sa[1]]: 'note two', u002: 'card note' },
    sure: marks([sa[0]]),
    fails: { [sa[0]]: 3, [sa[1]]: 2, [cp[5]]: 4 },
    cards: CARDS3,
  };
  const inBank = (ids: string[]) => [...ids].sort((x, y) => (ALL.includes(x) ? ALL.indexOf(x) : ALL.length + cardOrder.indexOf(x)) - (ALL.includes(y) ? ALL.indexOf(y) : ALL.length + cardOrder.indexOf(y)));
  const countText = (n: number) => (n === 0 ? 'No question matches.' : n === 1 ? '1 question' : `${n} questions`);
  // Types the query and checks the list of rows (first 100) and the count.
  async function expectSearch(page: Page, query: string, ids: string[], total = ids.length) {
    await gsearch(page).fill(query);
    await expect(page.locator('#gsearch-count'), query).toHaveText(countText(total));
    expect(await resultIds(page), query).toEqual(ids.slice(0, 100));
  }
  const searchPage = (open: (o?: import('./fixtures').OpenOpts) => Promise<Page>) => openWith(open, SEARCH_SEED);

  test('FM35: tier:core is:shaky lists exactly the Core questions marked Shaky, in bank order', async ({ open }) => {
    const page = await searchPage(open);
    await expect(gsearch(page)).toHaveAttribute('type', 'search');
    await expect(page.getByRole('searchbox', { name: 'Search all topics', exact: true })).toHaveAttribute('id', 'gsearch');
    await expect(page.locator('#gsearch-help')).toHaveText('Filters: tier:core, is:shaky, is:due, topic:sql. Put a minus sign (-) before a word or filter to leave it out.');
    await expectSearch(page, 'tier:core is:shaky', [cp[0], cp[1], cp[2], ca[0], ca[1]]);
    await expect(page.locator('#gsearch-results .rq-row').first()).toHaveAttribute('data-id', cp[0]);
    await expect(page.locator('#gsearch-error')).toBeHidden();
  });

  test('FM36: filters with the same key are OR, different keys AND, a leading - leaves out; keys and values ignore case', async ({ open }) => {
    const page = await searchPage(open);
    const shaky = Object.keys(SEARCH_SEED.shaky);
    const cases: [string, string[]][] = [
      ['tier:core tier:standard is:shaky', [cp[0], cp[1], cp[2], sp[0], sp[1], ca[0], ca[1]]],
      ['tier:core is:shaky is:known', [cp[0], cp[1], cp[2], cp[3], cp[4], ca[0], ca[1], ca[2]]],
      ['is:known -tier:core', [sp[2], 'u002']],                                      // a card has no tier, so -tier:core keeps it
      ['is:shaky -topic:api', [cp[0], cp[1], cp[2], sp[0], sp[1], 'u001']],
      ['topic:API is:SHAKY', [ca[0], ca[1], an[0]]],
      ['Tier:CORE Is:Shaky', [cp[0], cp[1], cp[2], ca[0], ca[1]]],
      ['-tier:core -tier:standard is:shaky', [an[0], 'u001']],                       // negated filters of one key must all hold
      ['tier:standard is:missed -is:sure', [sa[1]]],
      ['is:shaky is:missed', inBank([...shaky, sa[0], sa[1]])],
      ['  is:shaky    -   tier:core ', [cp[0], cp[1], cp[2], ca[0], ca[1]]],       // blanks and a lone - are ignored: tier:core is not negated
      ['is: tier: is:missed', [sa[0], sa[1]]],                                        // a filter with no value is ignored
    ];
    for (const [q, ids] of cases) await expectSearch(page, q, inBank(ids));
    await expect(page.locator('#gsearch-error')).toBeHidden();
  });

  test('FM36: the spec example mixes tier, mark, topic and a word; the word is looked up in the title and the shown answer', async ({ open }) => {
    const page = await searchPage(open);
    const five = [cp[0], cp[1], cp[2], sp[0], sp[1]];
    const has = (w: string) => five.filter(i => searchText(byId.get(i)!).includes(w));
    const word = 'retries';
    expect(has(word).length, 'the word tells the five apart').toBeGreaterThan(0);
    expect(has(word).length).toBeLessThan(5);
    await expectSearch(page, `tier:core tier:standard is:shaky -topic:api ${word}`, has(word));
    await expectSearch(page, 'tier:core tier:standard is:shaky -topic:api wait', has('wait'));
    await expectSearch(page, `tier:core tier:standard is:shaky -topic:api -${word}`, five.filter(i => !has(word).includes(i)));
    await expectSearch(page, 'ZEBRA', ['u001']);                                     // a card's title and answer are searched, ignoring case
    await expectSearch(page, 'quokka', ['u001']);
  });

  test('FM36: each is: filter and the topic: forms match what the table says', async ({ open }) => {
    const page = await searchPage(open);
    const cases: [string, string[]][] = [
      ['is:known', [cp[3], cp[4], sp[2], ca[2], 'u002']],
      ['is:shaky tier:niche', [an[0]]],
      ['is:missed', [sa[0], sa[1]]],
      ['is:new topic:api tier:core', ca.filter(i => ![ca[0], ca[1], ca[2], ca[3]].includes(i))],   // a mark or a review entry makes a question seen
      ['is:due', [cp[3], ca[2], sa[0]]],                                              // due today or earlier; not due tomorrow, not due in 5 days
      ['is:note', [cp[0], sa[1], 'u002']],
      ['is:sure', [sa[0]]],
      ['is:slipping', [cp[5], sa[0]]],                                                // fails 3 or more; sa[1] has 2
      ['is:card', cardOrder],
      ['is:card -is:known', ['u001', 'u003']],
    ];
    for (const [q, ids] of cases) await expectSearch(page, q, inBank(ids));
    const sql = bankQ.filter(q => q.file === '04-sql-databases').map(q => q.id);
    await expectSearch(page, 'topic:sql', sql);                                       // the file name without its number starts with sql
    await expectSearch(page, 'Topic:Typescript', bankQ.filter(q => q.file === '02-typescript-javascript').map(q => q.id));
    await expectSearch(page, 'topic:pw-locators', bankQ.filter(q => q.slug === 'pw-locators').map(q => q.id));   // a slug must be equal
    await expectSearch(page, 'topic:a', bankQ.filter(q => ['03-api', '08-ai-testing-and-tools', '11-agile-leadership'].includes(q.file)).map(q => q.id));
    await expectSearch(page, 'topic:my-cards', cardOrder);
    await expectSearch(page, 'topic:my', cardOrder);
    await expectSearch(page, 'topic:pw', []);                                         // not a start of a file name, not a slug
  });

  test('FM37: a word with a colon is text, not a filter: timeout: and a URL find the questions that contain them', async ({ open }) => {
    const page = await open({ time: NOW });
    const find = (w: string) => bankQ.filter(q => searchText(q).includes(w.toLowerCase())).map(q => q.id);
    const url = 'https://playwright.dev/docs/test-assertions';
    expect(find('timeout:').length).toBeGreaterThan(5);
    await expectSearch(page, 'timeout:', find('timeout:'));
    await expect(page.locator('#gsearch-error')).toBeHidden();
    await expectSearch(page, 'Timeout:', find('timeout:'));
    await expectSearch(page, url, find(url));
    await expectSearch(page, `tier:core ${url}`, find(url).filter(i => byId.get(i)!.tier === 'Core'));
    await expectSearch(page, 'zzzz:yyyy', []);                                        // an unknown key is a word, not an error
    await expect(page.locator('#gsearch-error')).toBeHidden();
  });

  test('FM38: an unknown tier or is value shows the alert with the value as typed and no rows; topic:zzz is only an empty result', async ({ open }) => {
    const page = await searchPage(open);
    const err = page.locator('#gsearch-error');
    await gsearch(page).fill('is:Bogus');
    await expect(err).toHaveAttribute('role', 'alert');
    await expect(err).toHaveText('Unknown filter is:Bogus. Use one of: known, shaky, missed, new, due, note, sure, slipping, card.');
    await expect(page.locator('#gsearch-results .rq-row')).toHaveCount(0);
    await gsearch(page).fill('is:shaky tier:gold');
    await expect(err).toHaveText('Unknown filter tier:gold. Use one of: core, standard, niche.');
    await expect(page.locator('#gsearch-results .rq-row')).toHaveCount(0);
    await gsearch(page).fill('topic:zzz');
    await expect(err).toBeHidden();
    await expect(page.locator('#gsearch-count')).toHaveText('No question matches.');
    await expect(page.locator('#gsearch-results .rq-row')).toHaveCount(0);
    await expect(page.locator('#gsearch-quiz')).toHaveCount(0);
  });

  test('FM39: more than 100 matches show 100 rows, the line "Showing the first 100.", and Quiz these N with the full N', async ({ open }) => {
    const page = await open({ time: NOW });
    const std = bankQ.filter(q => q.tier === 'Standard').map(q => q.id);
    expect(std.length).toBeGreaterThan(100);
    expect(std.length).toBeLessThan(1000);
    await expectSearch(page, 'tier:standard', std);
    await expect(page.locator('#gsearch-more')).toHaveText('Showing the first 100.');
    await expect(page.locator('#gsearch-quiz')).toHaveAccessibleName(`Quiz these ${std.length}`);
    await expect(page.locator('#gsearch-quiz')).toHaveText(`Quiz these ${std.length}`);
    await page.locator('#gsearch-quiz').click();
    await expect(page.locator('#quiz .qtop')).toContainText(`1 / ${std.length}`);
  });

  test('FM39: exactly 100 matches show no "Showing" line; 101 show it', async ({ open }) => {
    const std = bankQ.filter(q => q.tier === 'Standard').map(q => q.id);
    const page = await openWith(open, { shaky: marks(std.slice(0, 100)) });
    await expectSearch(page, 'is:shaky', std.slice(0, 100));
    await expect(page.locator('#gsearch-more')).toBeHidden();
    await expect(page.locator('#gsearch-quiz')).toHaveText('Quiz these 100');
    await reseed(page, { shaky: marks(std.slice(0, 101)) });
    await expectSearch(page, 'is:shaky', std.slice(0, 101));
    await expect(page.locator('#gsearch-more')).toHaveText('Showing the first 100.');
    await expect(page.locator('#gsearch-quiz')).toHaveText('Quiz these 101');
  });

  test('FM39: Quiz these N starts a round of the matches', async ({ open }) => {
    const page = await searchPage(open);
    await gsearch(page).fill('is:missed');
    await page.locator('#gsearch-quiz').click();
    await expect(page.locator('#quiz .qtop')).toContainText('1 / 2');
    expect([...(await playRound(page, 'missed'))].sort()).toEqual([sa[0], sa[1]].sort());
  });

  test('FM40: typing keeps focus and text; blanks only show the topics; clearing shows the topic list; the query survives Learn and is cleared by a reload', async ({ open }) => {
    const page = await searchPage(open);
    const list = page.locator('.toc-list'), note = page.locator('.toc-note'), results = page.locator('#gsearch-results');
    await expect(list).toBeVisible();
    await expect(note).toBeVisible();
    await expect(results).toBeHidden();
    await expect(page.locator('.toc #gsearch')).toBeVisible();
    await gsearch(page).click();
    await page.keyboard.type('   ');
    await expect(list).toBeVisible();
    await expect(results).toBeHidden();
    await gsearch(page).fill('');
    await gsearch(page).pressSequentially('is:shaky');
    await expect(gsearch(page)).toBeFocused();
    await expect(gsearch(page)).toHaveValue('is:shaky');
    await expect(results).toBeVisible();
    await expect(list).toBeHidden();
    await expect(note).toBeHidden();
    await expect(page.locator('#gsearch-count')).toHaveText('9 questions');
    await gsearch(page).pressSequentially(' tier:core');
    await expect(gsearch(page)).toBeFocused();
    await expect(gsearch(page)).toHaveValue('is:shaky tier:core');
    await expect(page.locator('#gsearch-count')).toHaveText('5 questions');
    await goTo(page, 'learn', '03-api');
    await expect(page.locator('#learn')).toBeVisible();
    await goTo(page, 'home');
    await expect(gsearch(page)).toHaveValue('is:shaky tier:core');
    await expect(page.locator('#gsearch-count')).toHaveText('5 questions');
    await expect(list).toBeHidden();
    await gsearch(page).fill('');
    await expect(list).toBeVisible();
    await expect(note).toBeVisible();
    await expect(results).toBeHidden();
    await gsearch(page).fill('is:missed');
    await reload(page);
    await expect(gsearch(page)).toHaveValue('');
    await expect(list).toBeVisible();
    await expect(results).toBeHidden();
  });

  test('FM41: a result row opens that question in Learn with #qNNNN in the address; a card opens too', async ({ open }) => {
    const page = await searchPage(open);
    await gsearch(page).fill('tier:core is:shaky');
    await page.locator(`#gsearch-results .rq-row[data-id="${ca[1]}"]`).click();
    await expect(page.locator('#learn')).toBeVisible();
    expect(await currentId(page)).toBe(ca[1]);
    expect(new URL(page.url()).hash).toBe(`#${ca[1]}`);
    await goTo(page, 'home');
    await expect(gsearch(page)).toHaveValue('tier:core is:shaky');
    await page.locator(`#gsearch-results .rq-row[data-id="${cp[0]}"]`).click();
    expect(await currentId(page)).toBe(cp[0]);
    expect(new URL(page.url()).hash).toBe(`#${cp[0]}`);
    await goTo(page, 'home');
    await gsearch(page).fill('is:card');
    await page.locator('#gsearch-results .rq-row[data-id="u002"]').click();
    await expect(page.locator('#reader')).toContainText('Second card?');
  });

  test('FM42: is:card lists only own cards; tier filters list no own card; rows carry a tier tag for bank questions only', async ({ open }) => {
    const page = await searchPage(open);
    await expectSearch(page, 'is:card', cardOrder);
    await expectSearch(page, 'is:card tier:core tier:standard tier:niche', []);
    for (const t of ['core', 'standard', 'niche']) {
      await gsearch(page).fill(`tier:${t} is:shaky`);
      expect(await resultIds(page), t).not.toContain('u001');
    }
    await gsearch(page).fill('is:shaky');
    const row = (id: string) => page.locator(`#gsearch-results .rq-row[data-id="${id}"]`);
    await expect(row(cp[0])).toContainText('Core');
    await expect(row(cp[0])).toContainText('Playwright');
    await expect(row('u001')).toContainText('My cards');
    await expect(row('u001')).not.toContainText(/\b(Core|Standard|Niche)\b/);
  });
});

// =====================================================================================================
// 30 Cheat sheet (FM43 to FM48)
// =====================================================================================================
test.describe('Cheat sheet (idea 30)', () => {


  test('FM43: the Playwright sheet lists every Core and Standard question in bank order; Core changes the list and the count; the address holds no question', async ({ open }) => {
    const page = await openWith(open, {});
    const pw = bankQ.filter(q => q.file === '01-playwright');
    await goTo(page, 'learn', '01-playwright');
    expect(new URL(page.url()).hash, 'Learn names the question in the address').toMatch(/^#q\d+$/);
    const samples = [pw[0], pw[Math.floor(pw.length / 2)], pw.at(-1)!].map(q => q.id);
    const learnTitle: Record<string, string> = {};
    for (const id of samples) { await openById(page, id); learnTitle[id] = (await page.locator('#reader h2').innerText()).trim(); }
    await expect(page.locator('#sheet-open')).toHaveText('Cheat sheet');
    await page.getByRole('button', { name: 'Cheat sheet', exact: true }).click();
    await expect(sheet(page)).toBeVisible();
    expect(new URL(page.url()).hash).toBe('');
    // Spec gap: "under the Learn tab" is read as the Learn tab staying selected.
    await expect(page.getByRole('button', { name: 'Learn', exact: true })).toHaveClass(/\bon\b/);
    await expect(sheet(page).locator('h1')).toHaveText('Cheat sheet: Playwright');
    await expect(sheetGroup(page).getByRole('button')).toHaveText(['Core', 'Core + Standard', 'Everything']);
    for (const [n, on] of [['Core', 'false'], ['Core + Standard', 'true'], ['Everything', 'false']] as const) await expect(sheetGroup(page).getByRole('button', { name: n, exact: true })).toHaveAttribute('aria-pressed', on);
    const std = idsOf(pw.filter(q => q.tier !== 'Niche')), core = idsOf(pw.filter(q => q.tier === 'Core'));
    expect(core.length).toBeLessThan(std.length);
    expect(await sheetIds(page)).toEqual(std);
    await expect(page.locator('#sheet-count')).toHaveText(`${std.length} questions`);
    for (const id of samples) await expect(item(page, id).locator('h3'), id).toHaveText(learnTitle[id]);
    await sheetGroup(page).getByRole('button', { name: 'Core', exact: true }).click();
    await expect(sheetGroup(page).getByRole('button', { name: 'Core', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(sheetGroup(page).getByRole('button', { name: 'Core + Standard', exact: true })).toHaveAttribute('aria-pressed', 'false');
    expect(await sheetIds(page)).toEqual(core);
    await expect(page.locator('#sheet-count')).toHaveText(`${core.length} questions`);
    await sheetGroup(page).getByRole('button', { name: 'Everything', exact: true }).click();
    expect(await sheetIds(page)).toEqual(idsOf(pw));
    await expect(page.locator('#sheet-count')).toHaveText(`${pw.length} questions`);
  });

  test('FM43: Everything adds the Niche questions (API testing has some, Playwright has none)', async ({ open }) => {
    // Spec gap: the spec names the Playwright sheet for this case, but Playwright has no Niche question, so Everything needs another topic.
    const page = await openWith(open, {});
    const api = bankQ.filter(q => q.file === '03-api');
    await openSheet(page, '03-api');
    await expect(sheet(page).locator('h1')).toHaveText('Cheat sheet: API testing');
    const counts = { core: api.filter(q => q.tier === 'Core').length, std: api.filter(q => q.tier !== 'Niche').length, all: api.length };
    expect(counts.all).toBeGreaterThan(counts.std);
    expect(await sheetIds(page)).toEqual(idsOf(api.filter(q => q.tier !== 'Niche')));
    await sheetGroup(page).getByRole('button', { name: 'Everything', exact: true }).click();
    expect(await sheetIds(page)).toEqual(idsOf(api));
    await expect(page.locator('#sheet-count')).toHaveText(`${counts.all} questions`);
    await sheetGroup(page).getByRole('button', { name: 'Core', exact: true }).click();
    expect(await sheetIds(page)).toEqual(idsOf(api.filter(q => q.tier === 'Core')));
    await expect(page.locator('#sheet-count')).toHaveText(`${counts.core} questions`);
  });

  test('FM44: Include common traps removes and brings back every .sheet-trap; a note shows as My note: ... with the checkbox on or off', async ({ open }) => {
    const file = bankQ.find(q => q.tier !== 'Niche' && !q.parts.Trap)!.file;           // a topic that has questions without a trap
    const scope = scopeOf(file);
    const withTrap = scope.filter(q => q.parts.Trap);
    expect(withTrap.length).toBeGreaterThan(0);
    expect(withTrap.length).toBeLessThan(scope.length);
    const [n0, n1] = [scope[0], scope[1]];
    const page = await openWith(open, { notes: { [n0.id]: 'my own words', [n1.id]: 'second note' } });
    await openSheet(page, file);
    const traps = page.locator('#sheet .sheet-trap');
    const box = page.getByRole('checkbox', { name: 'Include common traps', exact: true });
    await expect(box).toHaveAttribute('id', 'sheet-traps');
    await expect(box).toBeChecked();
    await expect(traps).toHaveCount(withTrap.length);
    expect(await traps.evaluateAll(els => els.every(e => (e.textContent ?? '').trim().startsWith('Trap:')))).toBe(true);
    const sample = withTrap.find(q => prefixOf(q.parts.Trap, 40).length >= 25)!;
    expect(norm(await item(page, sample.id).locator('.sheet-trap').innerText())).toContain(prefixOf(sample.parts.Trap, 40));
    const noTrap = scope.find(q => !q.parts.Trap)!;
    await expect(item(page, noTrap.id).locator('.sheet-trap')).toHaveCount(0);
    await expect(item(page, n0.id).locator('.sheet-note')).toHaveText('My note: my own words');
    await expect(page.locator('#sheet .sheet-note')).toHaveCount(2);
    await box.uncheck();
    await expect(traps).toHaveCount(0);
    await expect(page.locator('#sheet .sheet-note')).toHaveCount(2);
    await expect(item(page, n1.id).locator('.sheet-note')).toHaveText('My note: second note');
    expect((await sheetIds(page)).length).toBe(scope.length);
    await box.check();
    await expect(traps).toHaveCount(withTrap.length);
  });

  test('FM45: a sheet item holds the Short answer and nothing interactive: no button, textarea, details, follow-ups or full explanation', async ({ open }) => {
    const page = await openWith(open, {});
    const q = byId.get('q1013')!;                                                    // a task with Starter, Say, In the slot, follow-ups and a full solution
    expect(q.parts.Say && q.parts['In the slot'] && q.parts.Starter && q.followUps.length).toBeTruthy();
    await openSheet(page, '13-live-coding');
    const it = item(page, q.id);
    await expect(it).toHaveCount(1);
    const text = norm(await it.innerText());
    expect(text).toContain(prefixOf(q.parts.Say, 50));
    expect(text, 'the Short answer wins over In the slot').not.toContain(prefixOf(q.parts['In the slot'], 40));
    expect(text).not.toContain(plain(q.followUps[0].q));
    expect(text).not.toContain(prefixOf(q.parts.Starter, 40));
    if (q.parts['Full process']) expect(text).not.toContain(prefixOf(q.parts['Full process'], 40));
    await expect(page.locator('#sheet .sheet-item :is(button, textarea, details, summary, input, .editor, .cm-editor, a.report)')).toHaveCount(0);
    await expect(item(page, q.id).locator('.sheet-say')).toHaveCount(1);
  });


  test('FM46: the My cards sheet lists every card, has no Questions group, and shows the card answer and note', async ({ open }) => {
    const page = await openWith(open, { cards: CARDS3, notes: { u001: 'card note' } });
    await goTo(page, 'learn', 'my-cards');
    await expect(page.getByRole('button', { name: 'Cheat sheet', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Cheat sheet', exact: true }).click();
    await expect(sheet(page)).toBeVisible();
    await expect(sheet(page).locator('h1')).toHaveText('Cheat sheet: My cards');
    await expect(sheetGroup(page)).toHaveCount(0);
    expect((await sheetIds(page) as string[]).sort()).toEqual(cardOrder);
    await expect(page.locator('#sheet-count')).toHaveText('3 questions');
    await expect(item(page, 'u001').locator('h3')).toHaveText('Zebra card?');
    // Spec gap: a card's answer is its Say part (the page stores it that way), so .sheet-say shows it.
    expect(norm(await item(page, 'u001').locator('.sheet-say').innerText())).toContain('Use an explicit quokka');
    await expect(item(page, 'u001').locator('.sheet-note')).toHaveText('My note: card note');
    await expect(page.locator('#sheet .sheet-trap')).toHaveCount(0);
  });

  test('FM46: one card reads "1 question"', async ({ open }) => {
    const page = await openWith(open, { cards: { u001: CARDS3.u001 } });
    await goTo(page, 'learn', 'my-cards');
    await page.getByRole('button', { name: 'Cheat sheet', exact: true }).click();
    await expect(page.locator('#sheet-count')).toHaveText('1 question');
    expect(await sheetIds(page)).toEqual(['u001']);
  });

  test('FM47: Print or save as PDF calls window.print once per press; Back to the topic returns to the topic in Learn', async ({ watched: page }) => {
    await stubPrint(page);
    await load(page);
    await goTo(page, 'learn', '03-api');
    await page.getByRole('button', { name: 'Cheat sheet', exact: true }).click();
    await expect(sheet(page)).toBeVisible();
    await expect(page.locator('#sheet-print')).toHaveText('Print or save as PDF');
    expect(await prints(page)).toBe(0);
    await page.locator('#sheet-print').click();
    await expect.poll(() => prints(page)).toBe(1);
    await page.locator('#sheet-print').click();
    await expect.poll(() => prints(page)).toBe(2);
    await expect(page.locator('#sheet-back')).toHaveText('Back to the topic');
    await page.locator('#sheet-back').click();
    await expect(sheet(page)).toBeHidden();
    await expect(page.locator('#learn')).toBeVisible();
    await expect(page.locator('#side .side-title')).toHaveText('API testing');
    await expect(page.locator('#side-list .qlink').first()).toBeVisible();
    expect(await prints(page)).toBe(2);
  });

  for (const theme of THEMES) {
    test(`FM48: in print media only the sheet shows, its controls are gone, the text is black on white and an item does not break (${theme} theme)`, async ({ open }) => {
      const page = await openWith(open, { notes: { [ALL[0]]: 'a note' } }, { 'qa-bank-theme': theme });
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      await openSheet(page, '01-playwright');
      const display = (sel: string) => page.locator(sel).first().evaluate(e => getComputedStyle(e).display);
      await page.emulateMedia({ media: 'print' });
      for (const sel of ['header', '#save-error', '#home', '#learn', '#quiz', '#review', '#locators', '#sheet [aria-label="Questions"]', '#sheet-traps', '#sheet-print', '#sheet-back']) {
        expect(await display(sel), sel).toBe('none');
      }
      expect(await page.locator('#sheet-traps').evaluate(el => { const l = el.closest('label') ?? document.querySelector('label[for="sheet-traps"]'); return l ? getComputedStyle(l).display : 'no label'; })).toBe('none');
      for (const sel of ['#sheet', '#sheet h1', '#sheet-count', '#sheet .sheet-item']) expect(await display(sel), sel).not.toBe('none');
      await expect(page.locator('#sheet .sheet-item').first()).toBeVisible();
      const colours = await page.locator('#sheet h1, #sheet-count, #sheet .sheet-item h3, #sheet .sheet-say, #sheet .sheet-trap, #sheet .sheet-note').evaluateAll(els => els.map(e => {
        let bg = 'rgb(255, 255, 255)';
        for (let n: Element | null = e; n; n = n.parentElement) {
          const c = getComputedStyle(n).backgroundColor, a = /rgba\(.*,\s*([\d.]+)\)$/.exec(c);
          if (c !== 'rgba(0, 0, 0, 0)' && (!a || Number(a[1]) >= 0.99)) { bg = c; break; }
        }
        return { what: e.className || e.tagName, color: getComputedStyle(e).color, bg };
      }));
      expect(colours.length).toBeGreaterThan(5);
      for (const c of colours) { expect(c.color, `${c.what} text`).toBe('rgb(0, 0, 0)'); expect(c.bg, `${c.what} background`).toBe('rgb(255, 255, 255)'); }
      const breaks = await page.locator('#sheet .sheet-item').evaluateAll(els => els.map(e => getComputedStyle(e).breakInside));
      expect(breaks.length).toBeGreaterThan(100);
      expect(new Set(breaks)).toEqual(new Set(['avoid']));
    });
  }
});

// =====================================================================================================
// Screen and contrast (FM49, FM50)
// =====================================================================================================
test.describe('Screen and contrast', () => {

  const busyDays = Object.fromEntries(Array.from({ length: 120 }, (_, i) => [D(-i), 1 + (i * 7) % 30]));

  test('FM49: on a 390 px screen #ready, #activity and the search results cause no sideways scroll @narrow', { tag: '@narrow' }, async ({ open, fitsScreen }) => {
    const page = await openWith(open, { ...readyProgress(), days: busyDays });
    await expect(page.locator('.ready-row')).toHaveCount(12);
    await expect(page.getByRole('region', { name: 'Readiness', exact: true })).toBeVisible();
    await expect(page.locator('#heatmap .hm-cell').first()).toBeVisible();
    await expect(page.locator('#activity-line')).toBeVisible();
    await fitsScreen();
    await gsearch(page).fill('tier:standard');
    await expect(page.locator('#gsearch-results .rq-row')).toHaveCount(100);
    await expect(page.locator('#gsearch-more')).toBeVisible();
    await fitsScreen();
    await gsearch(page).fill('is:bogus');
    await expect(page.locator('#gsearch-error')).toBeVisible();
    await fitsScreen();
  });

  test('FM49: on a 390 px screen the exam setup, the question map with 50 questions, the ask and the summary cause no sideways scroll @narrow', { tag: '@narrow' }, async ({ open, fitsScreen }) => {
    const page = await open({ time: NOW });
    await openSetup(page);
    await page.getByRole('button', { name: 'Timed exam', exact: true }).click();
    await expect(page.getByRole('button', { name: '60 min', exact: true })).toBeVisible();
    await fitsScreen();
    await sizeBtn(page, '50').click();
    await tierBtn(page, 'core').click();
    await startBtn(page).click();
    await expect(clockText(page)).toBeVisible();
    await expect(page.locator('#tx-map button')).toHaveCount(50);
    await fitsScreen();
    await mapBtn(page, 50).click();
    await showBtn(page).click();
    await fitsScreen();
    await txFinish(page).click();
    await expect(page.locator('#tx-ask')).toBeVisible();
    await fitsScreen();
    await page.getByRole('button', { name: 'Yes, finish', exact: true }).click();
    await expect(page.locator('#tx-topics')).toBeVisible();
    await fitsScreen();
  });

  test('FM49: on a 390 px screen the cheat sheet causes no sideways scroll @narrow', { tag: '@narrow' }, async ({ open, fitsScreen }) => {
    const page = await openWith(open, { notes: { [ALL[0]]: 'a note with a long_unbroken_word_that_could_push_the_page_wider_than_the_phone_screen_if_it_were_not_wrapped_at_all' } });
    await openSheet(page, '01-playwright');
    await sheetGroup(page).getByRole('button', { name: 'Everything', exact: true }).click();
    await expect(page.locator('#sheet .sheet-item').first()).toBeVisible();
    await fitsScreen();
  });

  for (const theme of THEMES) {
    test(`FM50: .ready-pct, #activity-line, #gsearch-count and #tx-clock reach 4.5:1 in the ${theme} theme`, async ({ open }) => {
      const page = await openWith(open, { ...readyProgress(), days: busyDays, shaky: marks(sc('04-sql-databases').slice(0, 4)) }, { 'qa-bank-theme': theme });
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      await expect(page.locator('.ready-row')).toHaveCount(12);
      await expect(page.locator('.ready-pct').filter({ hasText: 'Not started' })).not.toHaveCount(0);   // both kinds of line are checked
      await expect(page.locator('.ready-pct').filter({ hasText: '% ready' })).not.toHaveCount(0);
      for (const sel of ['.ready-pct', '#activity-line']) {
        const c = await lowestContrast(page, sel);
        expect(c.checked, sel).toBeGreaterThan(0);
        expect(c.lowest, `${sel} in ${theme}`).toBeGreaterThanOrEqual(4.5);
      }
      await gsearch(page).fill('is:shaky');
      await expect(page.locator('#gsearch-count')).toBeVisible();
      const found = await lowestContrast(page, '#gsearch-count');
      expect(found.checked).toBeGreaterThan(0);
      expect(found.lowest, `#gsearch-count in ${theme}`).toBeGreaterThanOrEqual(4.5);
      await gsearch(page).fill('');
      await page.clock.pauseAt(new Date(NOW.getTime() + 3_600_000));
      await startExam(page, { size: '10' });
      for (const [label, ms] of [['at the start', 0], ['in the last minute', 29 * 60_000 + 30_000]] as const) {
        if (ms) await page.clock.runFor(ms);
        const c = await lowestContrast(page, '#tx-clock');
        expect(c.checked, `#tx-clock ${label}`).toBeGreaterThan(0);
        expect(c.lowest, `#tx-clock ${label} in ${theme}`).toBeGreaterThanOrEqual(4.5);
      }
    });
  }
});

// Found 2026-11-29: in 7 answers a table closes the follow-up list, and it was printed as raw `| … |` text.
test.describe('Follow-ups: a table after the last answer', () => {
  test('Learn draws the table of q0005 inside its follow-up, and no answer in the bank shows a raw table row', async ({ bank }) => {
    await openById(bank, 'q0005');
    await bank.locator('#reader details.block').evaluateAll(es => es.forEach(e => { (e as HTMLDetailsElement).open = true; }));
    const table = bank.locator('#reader .fu table');
    await expect(table).toHaveCount(1);
    await expect(table.locator('th')).toHaveText(['Who needs more time', 'Where to set it', 'Code']);
    const raw = await bank.evaluate(() => (window as any).eval('Q.filter(q => /\\|\\s*-{3,}\\s*\\|/.test(answer(q)) || /\\|\\s*-{3,}\\s*\\|/.test(answer(q, true))).map(q => q.id)'));
    expect(raw, 'answers that print a table as text').toEqual([]);
    // q0639: the table is in the short answer, which keeps its bold first sentence
    await openById(bank, 'q0639');
    await expect(bank.locator('#reader .say .lead')).toHaveText('I split it in two.');
    await expect(bank.locator('#reader .say table')).toHaveCount(1);
  });
  test('a quiz round draws the table when the last follow-up answer of q0005 is shown', async ({ bank }) => {
    await bank.evaluate(() => (window as any).eval("startQuiz([Q.find(q => q.id === 'q0005')])"));
    await showBtn(bank).click();
    await expect(bank.getByRole('region', { name: 'Follow-up questions', exact: true })).toBeVisible();
    for (let i = 0; i < 12 && await bank.getByRole('button', { name: 'Show follow-up answer', exact: true }).count(); i++) await bank.getByRole('button', { name: 'Show follow-up answer', exact: true }).click();
    await expect(bank.locator('#fu-done')).toBeVisible();
    await expect(bank.locator('.fu-chain .fa table')).toHaveCount(1);
    await expect(bank.getByRole('region', { name: 'Follow-up questions', exact: true })).not.toContainText('|---');
  });
});
