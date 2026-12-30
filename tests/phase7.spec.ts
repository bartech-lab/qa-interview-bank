// Phase 7 (docs/phase7-spec.md): confidence before reveal, leech alert, backlog spread, study plans.
// Written from the specs and the older tests only. "FMn" is failure mode n of docs/phase7-spec.md.
import fs from 'node:fs';
import type { Page } from '@playwright/test';
import {
  test, expect, addDays, ymd, saved, bankData, goTo, openById, progress, marks, ratingButton, rowIds, importFile, reload, seedAndReload,
  type OpenOpts,
} from './fixtures';
import { NOW, KEY, topicRows, exportOf, file, rawStore, openSetup, modeBtn, chip, sizeBtn, startBtn, card } from './phase6-helpers';

type Open = (o?: OpenOpts) => Promise<Page>;
const D = (n: number) => ymd(addDays(NOW, n));
const G = 5;                                           // daily goal used by the tests that seed a mix
const norm = (s: string) => s.replace(/[`*_]/g, '').replace(/\s+/g, ' ').trim();
const store = (page: Page) => saved(page) as Promise<Record<string, any>>;

// ---- the bank, read from topics/ (tiers) and from the page (order) ----
const idsOfTier = (...tiers: string[]) => topicRows.filter(t => tiers.includes(t.tier)).map(t => t.id);
const PLAN_SCOPE = { 7: idsOfTier('Core'), 30: idsOfTier('Core', 'Standard'), 90: topicRows.map(t => t.id) } as const;
type Len = 7 | 30 | 90;
const LENS: Len[] = [7, 30, 90];

// Opens a clocked page, reads the bank order from the page, writes the progress built from it, and reloads.
async function openWith(open: Open, build: (a: string[]) => Record<string, unknown>, extra: Record<string, string> = {}, time: Date | undefined = NOW) {
  const page = await open(time ? { time } : {});
  const a = (await bankData(page)).map(q => q.id);
  await seedAndReload(page, { [KEY]: progress(build(a)), ...extra });
  return { page, a };
}
const mixOf = (ids: string[], day = D(0)) => ({ mix: { day, ids }, mixSize: G });
const entry = (box: number, dueOff: number, extra: Record<string, unknown> = {}) => ({ box, last: D(dueOff - 3), due: D(dueOff), ...extra });

// ---- quiz helpers ----
const conf = (p: Page) => p.locator('#quiz').getByRole('group', { name: 'How sure are you?', exact: true });
const pickBtn = (p: Page, n: 'Sure' | 'Unsure' | 'Guess') => conf(p).getByRole('button', { name: n, exact: true });
const showBtn = (p: Page) => p.getByRole('button', { name: /Show answer/ });
type Pick = 'Sure' | 'Unsure' | 'Guess' | 'space' | 'button';
async function reveal(page: Page, pick: Pick) {
  await expect(showBtn(page)).toBeVisible();
  if (pick === 'space') await page.keyboard.press('Space');
  else if (pick === 'button') await showBtn(page).click();
  else await pickBtn(page, pick).click();
  await expect(showBtn(page)).toBeHidden();
}
// Answers the question on screen: reveal with a pick (or none), then rate.
async function answer(page: Page, how: 'missed' | 'shaky' | 'known', pick: Pick = 'button') {
  await reveal(page, pick);
  if (pick === 'Sure' || pick === 'Unsure' || pick === 'Guess') await expect(page.locator('#conf-said')).toHaveText(`You said: ${pick}`);
  else await expect(page.locator('#conf-said')).toHaveCount(0);
  await ratingButton(page, how).click();
}
async function startMix(page: Page) {
  await page.locator('#mix-start').click();
  await expect(showBtn(page)).toBeVisible();
}
const leech = (n: number) => `You didn't know this ${n} times. Read the whole answer slowly, follow-ups included, and write a note in your own words.`;

async function askedId(page: Page): Promise<string> {
  const text = norm(await page.locator('#quiz').innerText());
  const all = await bankData(page);
  return all.filter(q => text.includes(norm(q.q))).sort((x, y) => y.q.length - x.q.length)[0].id;
}

// ---- backlog data: boxes and due days that disagree, so weakest first differs from oldest due first ----
type Bl = { p: number; box: number; due: number; sure?: boolean };
const BL: Bl[] = [
  { p: 30, box: 2, due: -3 }, { p: 31, box: 2, due: -3 },        // tie: bank order
  { p: 32, box: 4, due: -20 },                                    // oldest due, strongest box
  { p: 33, box: 0, due: -1 }, { p: 34, box: 1, due: -9 }, { p: 35, box: 1, due: -2 },
  { p: 36, box: 3, due: -15 }, { p: 37, box: 0, due: -6 },
  { p: 38, box: 3, due: -4, sure: true },                         // confident miss: first
  { p: 39, box: 2, due: -10 }, { p: 40, box: 4, due: -5 },
  { p: 41, box: 1, due: -2 },                                     // tie with p 35: bank order
];
const weakestFirst = (list: Bl[]) => [...list].sort((x, y) =>
  Number(!!y.sure) - Number(!!x.sure) || x.box - y.box || x.due - y.due || x.p - y.p);
const oldestFirst = (list: Bl[]) => [...list].sort((x, y) => x.due - y.due || x.p - y.p);
// Progress with a mix of two due questions and three new ones, plus the backlog list (inserted in reverse storage order).
function backlogProgress(a: string[], list: Bl[] = BL, extra: Record<string, unknown> = {}) {
  const rev = [...list].reverse();
  const sure = list.filter(e => e.sure);
  return {
    known: marks(list.filter(e => !e.sure).map(e => a[e.p]).concat([a[0], a[1]])),
    missed: marks(sure.map(e => a[e.p])),
    sure: marks(sure.map(e => a[e.p])),
    srs: { ...Object.fromEntries(rev.map(e => [a[e.p], entry(e.box, e.due)])), [a[0]]: entry(0, -1), [a[1]]: entry(0, -2) },
    ...mixOf(a.slice(0, 5)),
    ...extra,
  };
}
const backlogText = (n: number, d: number) =>
  `${n} more reviews are due beyond today's mix. Spread them over the next ${d} ${d === 1 ? 'day' : 'days'}, weakest first?`;

// ---- plan model: the rules of the spec ----
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const longDay = (n: number) => { const d = addDays(NOW, n); return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`; };
const numRe = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',?');   // 1057 or 1,057: the spec fixes the comma only for the buttons
const TITLE = { 7: '1-week plan: Core', 30: '1-month plan: Core + Standard', 90: '3-month plan: everything' } as const;
type PlanM = { title: string; bar: RegExp; line: RegExp; status: string; pace: RegExp | null; E: number; N: number; S: number; K: number };
function planModel(len: Len, startOff: number, base: number, seen: string[], known: string[], todayOff = 0): PlanM {
  const sc = new Set(PLAN_SCOPE[len]);
  const N = sc.size, S = new Set(seen.filter(i => sc.has(i))).size, K = new Set(known.filter(i => sc.has(i))).size, U = N - S;
  const day = Math.max(1, todayOff - startOff + 1);
  const E = Math.min(N, base + Math.ceil((N - base) * day / len));
  const status = S > E ? `${S - E} ahead of plan` : S === E ? 'On track' : `${E - S} to go today to stay on track`;
  const P = Math.ceil(U / (len - day + 1));
  const end = longDay(startOff + len - 1);
  return {
    title: day > len ? `The plan ended on ${end}: ${S} of ${N} seen, ${K} known.` : `${TITLE[len]}, day ${day} of ${len}`,
    bar: new RegExp(`^${numRe(K)} known, ${numRe(S - K)} seen but not known, ${numRe(U)} unseen$`),
    line: new RegExp(`^${numRe(S)} of ${numRe(N)} seen, ${numRe(K)} known$`),
    status,
    pace: U > 0 ? new RegExp(`^To finish by ${end}: ${P} new questions? a day$`) : null,
    E, N, S, K,
  };
}
async function expectPlan(page: Page, m: PlanM) {
  await expect(page.locator('#plan-title')).toHaveText(m.title);
  await expect(page.locator('#plan-bar')).toHaveAttribute('role', 'img');
  await expect(page.locator('#plan-bar')).toHaveAttribute('aria-label', m.bar);
  await expect(page.locator('#plan-line')).toHaveText(m.line);
  await expect(page.locator('#plan-status')).toHaveText(m.status);
  if (m.pace) await expect(page.locator('#plan-pace')).toHaveText(m.pace);
  else await expect(page.locator('#plan-pace')).toBeHidden();
  await expect(page.locator('#plan-stop')).toHaveAccessibleName('Stop the plan');
}
// Marks and srs entries for chosen ids; `seen` lists every id that counts as seen, `known` the known ones.
function marked(spec: { known?: string[]; shaky?: string[]; missed?: string[]; srsOnly?: string[]; notesOnly?: string[] }) {
  const srsIds = spec.srsOnly ?? [];
  return {
    p: {
      known: marks(spec.known ?? []), shaky: marks(spec.shaky ?? []), missed: marks(spec.missed ?? []),
      notes: Object.fromEntries((spec.notesOnly ?? []).map(i => [i, 'a note'])),
      srs: Object.fromEntries(srsIds.map(i => [i, entry(1, 10)])),
    },
    seen: [...(spec.known ?? []), ...(spec.shaky ?? []), ...(spec.missed ?? []), ...srsIds],
    known: spec.known ?? [],
  };
}
const pickTier = (tier: string, from: number, n: number) => topicRows.filter(t => t.tier === tier).slice(from, from + n).map(t => t.id);

// =====================================================================================================
// Saved progress (FM1 to FM6)
// =====================================================================================================

test('FM1: progress with none of the new keys loads unchanged; no banner, no offer, no plan', async ({ open }) => {
  let seeded: Record<string, any> = {};
  const { page, a } = await openWith(open, a => {
    seeded = {
      known: marks([a[0], a[1]]), shaky: marks([a[2]]), missed: marks([a[3]]), notes: { [a[4]]: 'my note' }, code: { [a[5]]: '// mine' },
      srs: { [a[0]]: entry(1, 10), [a[1]]: entry(2, 20), [a[3]]: entry(0, -1) },
      cards: { u001: card('A card?', 'Yes', 'Acme') }, companies: { Acme: 'note' }, exam: D(30),
      ...mixOf(a.slice(10, 15)),
    };
    return seeded;
  });
  await expect(page.locator('#plan-7')).toBeVisible();
  await expect(page.locator('#plan-title')).toBeHidden();
  await expect(page.locator('#backlog')).toBeHidden();
  await openById(page, a[3]);
  await expect(page.locator('#reader .leech')).toHaveCount(0);
  await page.locator('.shaky-btn').click();                               // a save: the page rewrites its progress
  const s = await store(page);
  for (const k of ['known', 'code', 'cards', 'companies', 'exam', 'mix']) expect(s[k], k).toEqual(seeded[k]);
  expect(s.shaky).toEqual(marks([a[2], a[3]]));
  expect(s.notes).toEqual(seeded.notes);
  expect(s.srs[a[0]]).toEqual(seeded.srs[a[0]]);
  expect(s.srs[a[1]]).toEqual(seeded.srs[a[1]]);
  expect(s.sure ?? {}).toEqual({});
  expect(s.fails ?? {}).toEqual({});
  expect(s.plan ?? null).toBeNull();
});

test('FM2: bad sure and fails entries are dropped one by one, the good ones load, a good plan loads', async ({ open }) => {
  const { page, a } = await openWith(open, a => ({
    missed: marks([a[0], a[1]]),
    sure: { [a[0]]: 1, [a[1]]: 2, [a[2]]: 1 },                                    // a[2] is not in missed: dropped silently
    fails: { [a[3]]: 0, [a[4]]: '3', [a[5]]: 2.5, [a[6]]: -1, [a[7]]: 1000001, [a[8]]: 5, [a[9]]: 1000000 },
    plan: { len: 30, start: D(-3), base: 0 },
  }));
  await goTo(page, 'review');
  await page.locator('#review').getByRole('button', { name: 'Was sure', exact: true }).click();
  expect(await rowIds(page)).toEqual([a[0]]);
  await goTo(page, 'home');
  await expect(page.locator('#plan-title')).toHaveText(`${TITLE[30]}, day 4 of 30`);
  for (const id of [a[3], a[4], a[5], a[6], a[7]]) { await openById(page, id); await expect(page.locator('#reader .leech'), id).toHaveCount(0); }
  for (const id of [a[8], a[9]]) { await openById(page, id); await expect(page.locator('#reader .leech'), id).toBeVisible(); }
  await openById(page, a[10]);
  await page.locator('.known-btn').click();                                       // a save
  const s = await store(page);
  expect(s.sure).toEqual({ [a[0]]: 1 });
  expect(s.fails).toEqual({ [a[8]]: 5, [a[9]]: 1000000 });
  expect(s.plan).toEqual({ len: 30, start: D(-3), base: 0 });
});

const BAD_PLANS: [string, unknown][] = [
  ['len 14', { len: 14, start: D(-1), base: 0 }],
  ['len as a string', { len: '7', start: D(-1), base: 0 }],
  ['start 2026-02-30', { len: 7, start: '2026-02-30', base: 0 }],
  ['start not a day', { len: 7, start: 'soon', base: 0 }],
  ['base -1', { len: 7, start: D(-1), base: -1 }],
  ['base 2.5', { len: 7, start: D(-1), base: 2.5 }],
  ['base missing', { len: 7, start: D(-1) }],
  ['a string instead of an object', 'plan'],
];
for (const [name, bad] of BAD_PLANS) {
  test(`FM2: a plan with ${name} is dropped as a whole on load, the rest loads`, async ({ open }) => {
    const { page, a } = await openWith(open, a => ({ known: marks([a[0]]), plan: bad }));
    await expect(page.locator('#plan-7')).toBeVisible();
    await expect(page.locator('#plan-title')).toBeHidden();
    await openById(page, a[1]);
    await page.locator('.known-btn').click();
    const s = await store(page);
    expect(s.plan ?? null).toBeNull();
    expect(Object.keys(s.known).sort()).toEqual([a[0], a[1]].sort());
  });
}

const BAD_IMPORTS: [string, (a: string[]) => Record<string, unknown>][] = [
  ['sure 2', a => ({ missed: marks([a[0]]), sure: { [a[0]]: 2 } })],
  ['sure "1"', a => ({ missed: marks([a[0]]), sure: { [a[0]]: '1' } })],
  ['fails 0', a => ({ fails: { [a[0]]: 0 } })],
  ['fails -1', a => ({ fails: { [a[0]]: -1 } })],
  ['fails 2.5', a => ({ fails: { [a[0]]: 2.5 } })],
  ['fails "3"', a => ({ fails: { [a[0]]: '3' } })],
  ['fails 1000001', a => ({ fails: { [a[0]]: 1000001 } })],
  ['a good fails entry beside a bad one', a => ({ fails: { [a[0]]: 3, [a[1]]: 0 } })],
  ['plan len 14', () => ({ plan: { len: 14, start: D(-1), base: 0 } })],
  ['plan start 2026-02-30', () => ({ plan: { len: 7, start: '2026-02-30', base: 0 } })],
  ['plan base -1', () => ({ plan: { len: 7, start: D(-1), base: -1 } })],
  ['plan base 2.5', () => ({ plan: { len: 7, start: D(-1), base: 2.5 } })],
  ['plan as a string', () => ({ plan: 'x' })],
];
for (const [name, build] of BAD_IMPORTS) {
  test(`FM3: an import file with ${name} is rejected whole and storage stays byte-identical`, async ({ open }) => {
    const { page, a } = await openWith(open, a => ({ known: marks([a[7]]), notes: { [a[8]]: 'mine' } }));
    const before = await rawStore(page);
    await page.locator('#import-input').setInputFiles(file(exportOf(build(a))));
    await expect(page.locator('#import-msg')).toHaveAttribute('data-kind', 'error');
    await expect(page.locator('#import-msg')).not.toBeEmpty();
    await expect(page.locator('#import-ask')).toBeHidden();
    expect(await rawStore(page)).toBe(before);
    await reload(page);
    expect(await rawStore(page)).toBe(before);
  });
}

test('FM4: sure for a question that is not in missed is dropped on load, and an import file with it is accepted', async ({ open }) => {
  const { page, a } = await openWith(open, a => ({ known: marks([a[1]]), missed: marks([a[0]]), sure: { [a[0]]: 1, [a[1]]: 1 } }));
  await goTo(page, 'review');
  await page.locator('#review').getByRole('button', { name: 'Was sure', exact: true }).click();
  expect(await rowIds(page)).toEqual([a[0]]);
  await goTo(page, 'home');
  await page.locator('#import-input').setInputFiles(file(exportOf({ known: marks([a[2]]), missed: marks([a[3]]), sure: { [a[3]]: 1, [a[2]]: 1 } })));
  await expect(page.locator('#import-ask')).toBeVisible();
  await page.getByRole('button', { name: 'Yes, replace', exact: true }).click();
  await expect(page.locator('#import-msg')).toHaveAttribute('data-kind', 'ok');
  expect((await store(page)).sure).toEqual({ [a[3]]: 1 });
});

test('FM5: export, then import into an empty page: sure, fails and plan come back equal', async ({ open }) => {
  const seed: Record<string, unknown> = {};
  const { page } = await openWith(open, a => {
    Object.assign(seed, {
      known: marks([a[0]]), missed: marks([a[1], a[2]]), sure: { [a[1]]: 1 }, fails: { [a[2]]: 4, [a[1]]: 1, [a[5]]: 1000000 },
      plan: { len: 90, start: D(-2), base: 3 },
    });
    return seed;
  });
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export progress', exact: true }).click()]);
  const exported = JSON.parse(fs.readFileSync((await download.path())!, 'utf8'));
  expect(exported.progress.sure).toEqual(seed.sure);
  expect(exported.progress.fails).toEqual(seed.fails);
  expect(exported.progress.plan).toEqual(seed.plan);
  await page.getByRole('button', { name: 'Reset my progress', exact: true }).click();
  await page.getByRole('button', { name: 'Yes, reset', exact: true }).click();
  expect((await store(page)).fails ?? {}).toEqual({});
  await page.locator('#import-input').setInputFiles(importFile(exported));
  await page.getByRole('button', { name: 'Yes, replace', exact: true }).click();
  await expect(page.locator('#import-msg')).toHaveAttribute('data-kind', 'ok');
  const s = await store(page);
  expect(s.sure).toEqual(seed.sure);
  expect(s.fails).toEqual(seed.fails);
  expect(s.plan).toEqual(seed.plan);
});

test('FM6: Reset clears sure, fails and plan, also after a reload', async ({ open }) => {
  const { page } = await openWith(open, a => ({
    known: marks([a[0]]), missed: marks([a[1]]), sure: { [a[1]]: 1 }, fails: { [a[1]]: 3 }, plan: { len: 7, start: D(-1), base: 0 },
  }));
  await expect(page.locator('#plan-title')).toBeVisible();
  await page.getByRole('button', { name: 'Reset my progress', exact: true }).click();
  await page.getByRole('button', { name: 'Yes, reset', exact: true }).click();
  for (const reloaded of [false, true]) {
    if (reloaded) await reload(page);
    const s = await store(page);
    expect(s.sure ?? {}).toEqual({});
    expect(s.fails ?? {}).toEqual({});
    expect(s.plan ?? null).toBeNull();
    await expect(page.locator('#plan-title')).toBeHidden();
    await expect(page.locator('#plan-7')).toBeVisible();
  }
});

// =====================================================================================================
// Two tabs (FM7 to FM9). These tests run on the real clock: the fixtures give two tabs without a pinned time.
// =====================================================================================================

const TODAY_REAL = () => ymd(new Date());
const dayReal = (n: number) => ymd(addDays(new Date(), n));
async function seedBoth(a: Page, b: Page, p: Record<string, unknown>) {
  await a.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY, progress(p)]);
  await reload(a);
  await reload(b);
}

test('FM7: tab A rates Didn\'t know with Sure; stale tab B rates another question Knew it; both survive', async ({ bank: a, secondTab: b }) => {
  const ids = (await bankData(a)).map(q => q.id);
  await seedBoth(a, b, { ...mixOf(ids.slice(0, 5), TODAY_REAL()) });
  await openById(b, ids[20]);                                                      // B is now stale
  await startMix(a);
  await answer(a, 'missed', 'Sure');
  await expect.poll(async () => (await store(a)).sure).toEqual({ [ids[0]]: 1 });
  await b.locator('.known-btn').click();
  await expect.poll(async () => (await store(a)).known).toEqual({ [ids[20]]: 1 });  // polled: tab A sees tab B's write a moment later
  const s = await store(a);
  expect(s.sure).toEqual({ [ids[0]]: 1 });
  expect(s.fails).toEqual({ [ids[0]]: 1 });
  expect(s.missed).toEqual({ [ids[0]]: 1 });
  expect(s.known).toEqual({ [ids[20]]: 1 });
});

test('FM8: tab A starts a plan; stale tab B rates a question; the plan stays', async ({ bank: a, secondTab: b }) => {
  const ids = (await bankData(a)).map(q => q.id);
  await seedBoth(a, b, { known: marks([ids[0]]) });
  await expect(b.locator('#plan-7')).toBeVisible();                                // B shows no plan: it is stale from here
  await openById(b, ids[3]);
  await a.locator('#plan-30').click();
  await expect.poll(async () => (await store(a)).plan?.len).toBe(30);
  const plan = (await store(a)).plan;
  expect(plan.start).toBe(TODAY_REAL());
  await b.locator('.known-btn').click();
  // Polled: Chromium shows tab B's write to tab A a moment later (read too early in CI run 46292609149).
  await expect.poll(async () => Object.keys((await store(a)).known).sort()).toEqual([ids[0], ids[3]].sort());
  expect((await store(a)).plan).toEqual(plan);
});

test('FM9: tab A rates two backlog questions; stale tab B presses Spread them; the rated ones keep their new due', async ({ bank: a, secondTab: b }) => {
  const ids = (await bankData(a)).map(q => q.id);
  const back = Array.from({ length: 8 }, (_, k) => ids[30 + k]);                  // back[0] is due 8 days ago, back[7] yesterday; all box 1
  const dueOf = (k: number) => dayReal(-(8 - k));
  await seedBoth(a, b, {
    shaky: marks(back),
    srs: Object.fromEntries(back.map((id, k) => [id, { box: 1, last: dayReal(-20), due: dueOf(k) }])),
    ...mixOf(ids.slice(0, 5), TODAY_REAL()),
  });
  await expect(b.locator('#backlog')).toContainText('8 more reviews');             // B now holds all 8 as the backlog
  for (const k of [0, 1]) {
    await openById(a, back[k]);
    await a.locator('.known-btn').click();
    await expect.poll(async () => (await store(a)).srs[back[k]].due).not.toBe(dueOf(k));
  }
  const afterA = (await store(a)).srs;
  await b.getByRole('button', { name: 'Spread them', exact: true }).click();
  await expect(b.locator('#backlog')).toHaveText(/Spread 6 reviews over the next 2 days\./);
  await expect.poll(async () => (await store(a)).srs[back[7]].due).toBe(dayReal(2));  // polled: tab A sees tab B's write a moment later
  const s = await store(a);
  expect(s.srs[back[0]]).toEqual(afterA[back[0]]);
  expect(s.srs[back[1]]).toEqual(afterA[back[1]]);
  // the six left, all box 1: oldest due first, 5 a day
  [2, 3, 4, 5, 6].forEach(k => expect(s.srs[back[k]].due, `back ${k}`).toBe(dayReal(1)));
  expect(s.srs[back[7]].due).toBe(dayReal(2));
});

// =====================================================================================================
// 21 Confidence before reveal (FM10 to FM17)
// =====================================================================================================

test('FM10: Sure then Didn\'t know sets sure; the summary lists confident misses first and tags them Was sure', async ({ open }) => {
  const { page, a } = await openWith(open, a => ({ ...mixOf(a.slice(0, 5)) }));
  await startMix(page);
  await expect(conf(page)).toBeVisible();
  await expect(conf(page).getByRole('button')).toHaveText(['Sure', 'Unsure', 'Guess']);
  await expect(showBtn(page)).toBeVisible();
  await answer(page, 'missed', 'Guess');           // a[0]: Didn't know, no confidence
  await answer(page, 'shaky', 'Unsure');           // a[1]: Shaky
  await answer(page, 'missed', 'Sure');            // a[2]: confident miss
  await answer(page, 'known', 'Sure');
  await answer(page, 'known', 'button');
  const s = await store(page);
  expect(s.sure).toEqual({ [a[2]]: 1 });
  expect(s.missed).toEqual(marks([a[0], a[2]]));
  const summary = page.locator('.summary');
  await expect(summary).toBeVisible();
  const text = norm(await summary.innerText());
  const bank = await bankData(page);
  const at = (id: string) => text.indexOf(norm(bank.find(q => q.id === id)!.q).slice(0, 40));
  expect(at(a[2]), 'confident miss is listed').toBeGreaterThanOrEqual(0);
  expect(at(a[2])).toBeLessThan(at(a[1]));
  expect(at(a[1])).toBeLessThan(at(a[0]));
  await expect(summary.locator('.tag').filter({ hasText: 'Was sure' })).toHaveCount(1);
  await expect(summary.locator('.tag').filter({ hasText: /Didn['’]t know/ }).first()).toBeVisible();
});

for (const how of ['known', 'shaky'] as const) {
  test(`FM11: Sure then ${how === 'known' ? 'Knew it' : 'Shaky'} leaves no sure entry, also when one was saved before`, async ({ open }) => {
    const { page, a } = await openWith(open, a => ({ missed: marks([a[1]]), sure: { [a[1]]: 1 }, ...mixOf(a.slice(0, 5)) }));
    await startMix(page);
    await answer(page, how, 'Sure');                                               // a[0], not saved before
    await expect.poll(async () => Object.keys((await store(page))[how] ?? {})).toEqual([a[0]]);
    expect((await store(page)).sure).toEqual({ [a[1]]: 1 });                      // nothing was added for a[0]
    await answer(page, how, 'Sure');                                               // a[1] had sure before: rating removes it
    await expect.poll(async () => (await store(page)).sure ?? {}).toEqual({});
  });
}

for (const pick of ['Unsure', 'Guess'] as const) {
  test(`FM12: ${pick}, then Didn't know removes a saved sure entry`, async ({ open }) => {
    const { page, a } = await openWith(open, a => ({ missed: marks([a[0]]), sure: { [a[0]]: 1 }, ...mixOf(a.slice(0, 5)) }));
    await startMix(page);
    await answer(page, 'missed', pick);
    await expect.poll(async () => (await store(page)).fails).toEqual({ [a[0]]: 1 });
    expect((await store(page)).sure ?? {}).toEqual({});
  });
}

test('FM13: Space with no pick shows the answer with no #conf-said; Didn\'t know removes a saved sure entry', async ({ open }) => {
  const { page, a } = await openWith(open, a => ({ missed: marks([a[0]]), sure: { [a[0]]: 1 }, ...mixOf(a.slice(0, 5)) }));
  await startMix(page);
  await expect(conf(page)).toBeVisible();
  await answer(page, 'missed', 'space');
  await expect.poll(async () => (await store(page)).fails).toEqual({ [a[0]]: 1 });
  expect((await store(page)).sure ?? {}).toEqual({});
});

test('FM14: Sure, then End before rating, saves nothing', async ({ open }) => {
  const { page } = await openWith(open, a => ({ ...mixOf(a.slice(0, 5)) }));
  await startMix(page);
  const before = await rawStore(page);
  await pickBtn(page, 'Sure').click();
  await expect(page.locator('#conf-said')).toHaveText('You said: Sure');
  await page.getByRole('button', { name: /^End/ }).click();
  await expect(page.getByRole('button', { name: /^End/ })).toHaveCount(0);
  expect(await rawStore(page)).toBe(before);
  await reload(page);
  expect((await store(page)).sure ?? {}).toEqual({});
});

test('FM15: a confident miss that is newer-due leads a new day\'s mix and the Review Due list', async ({ open }) => {
  const { page, a } = await openWith(open, a => ({
    known: marks([a[5], a[6]]), missed: marks([a[9]]), sure: { [a[9]]: 1 },
    srs: { [a[5]]: entry(2, -5), [a[6]]: entry(1, -3), [a[9]]: entry(0, 0) },       // a[9]: due today, the newest due
    mix: { day: D(-1), ids: a.slice(100, 110) },                                    // yesterday's mix: a new one is built
  }));
  const mix = (await store(page)).mix;
  expect(mix.day).toBe(D(0));
  expect(mix.ids.slice(0, 3)).toEqual([a[9], a[5], a[6]]);
  await goTo(page, 'review');
  await page.locator('#review').getByRole('button', { name: 'Due', exact: true }).click();
  expect(await rowIds(page)).toEqual([a[9], a[5], a[6]]);
  await page.locator('#review').getByRole('button', { name: 'All', exact: true }).click();
  expect((await rowIds(page)).slice(0, 3)).toEqual([a[9], a[5], a[6]]);
});

test('FM15: Keep going asks the confident miss that is due before an older due question', async ({ open }) => {
  const { page, a } = await openWith(open, a => ({
    known: marks([a[5], a[9]].concat(a.slice(0, 5))), missed: marks([a[8]]), sure: { [a[8]]: 1 },
    srs: { ...Object.fromEntries(a.slice(0, 5).map(i => [i, { box: 0, last: D(0), due: D(1) }])), [a[5]]: entry(2, -9), [a[9]]: entry(2, -4), [a[8]]: entry(0, -1) },
    ...mixOf(a.slice(0, 5)),
  }));
  await expect(page.locator('#mix-start')).toHaveText('Keep going');
  await startMix(page);
  expect(await askedId(page)).toBe(a[8]);
});

test('FM16: without confident misses the oldest due leads, even when it sits in a higher box; a confident miss that is not due does not jump', async ({ open }) => {
  const { page, a } = await openWith(open, a => ({
    known: marks([a[3], a[4], a[5]]), missed: marks([a[7]]), sure: { [a[7]]: 1 },
    srs: { [a[3]]: entry(4, -10), [a[4]]: entry(0, -2), [a[5]]: entry(1, -6), [a[7]]: entry(0, 3) },   // a[7]: not due yet
  }));
  const ids = (await store(page)).mix.ids;
  expect(ids.slice(0, 3)).toEqual([a[3], a[5], a[4]]);
  await goTo(page, 'review');
  await page.locator('#review').getByRole('button', { name: 'Due', exact: true }).click();
  expect(await rowIds(page)).toEqual([a[3], a[5], a[4]]);
});

test('FM17: a mock interview shows no confidence group, a quiz round does', async ({ open }) => {
  const page = await open({ time: NOW });
  await openSetup(page);
  await chip(page, 'Playwright').click();
  await sizeBtn(page, '10').click();
  await startBtn(page).click();
  await expect(conf(page)).toBeVisible();
  await page.getByRole('button', { name: /^End/ }).click();
  await goTo(page, 'setup');
  await openSetup(page);
  await modeBtn(page, 'mock').click();
  await chip(page, 'Playwright').click();
  await sizeBtn(page, '10').click();
  await startBtn(page).click();
  await expect(page.getByRole('timer', { name: 'Time on this question', exact: true })).toBeVisible();
  await expect(page.getByText('How sure are you?')).toHaveCount(0);
  await expect(page.getByRole('group', { name: 'How sure are you?', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Show answer Space', exact: true }).click();
  await expect(ratingButton(page, 'known')).toBeVisible();
  await expect(page.locator('#conf-said')).toHaveCount(0);
});

// =====================================================================================================
// 22 Leech alert (FM18 to FM22)
// =====================================================================================================

test('FM18: fails 2 shows no banner in the quiz or Learn; fails 3 shows it in both with "3 times"', async ({ open }) => {
  const { page, a } = await openWith(open, a => ({ fails: { [a[0]]: 2, [a[1]]: 3 }, ...mixOf(a.slice(0, 5)) }));
  await startMix(page);
  await reveal(page, 'button');                                                    // a[0], fails 2
  await expect(page.locator('#quiz .leech')).toHaveCount(0);
  await ratingButton(page, 'shaky').click();
  await reveal(page, 'button');                                                    // a[1], fails 3
  const banner = page.locator('#quiz .leech');
  await expect(banner).toHaveAttribute('role', 'note');
  await expect(banner).toContainText(leech(3));
  await expect(banner.locator('textarea.note')).toHaveAccessibleName('My note');
  await page.getByRole('button', { name: /^End/ }).click();
  await openById(page, a[0]);
  await expect(page.locator('#reader .article')).toBeVisible();
  await expect(page.locator('#reader .leech')).toHaveCount(0);
  await openById(page, a[1]);
  const learn = page.locator('#reader .leech');
  await expect(learn).toHaveAttribute('role', 'note');
  await expect(learn).toContainText(leech(3));
  await expect(learn.locator('textarea')).toHaveCount(0);
  await expect(page.locator('#reader').getByRole('textbox', { name: 'My note', exact: true })).toHaveCount(1);   // Learn's own box stays
});

test('FM19: Didn\'t know from 2 makes 3, Knew it deletes fails, Shaky keeps it', async ({ open }) => {
  const { page, a } = await openWith(open, a => ({ fails: { [a[0]]: 2, [a[1]]: 3, [a[2]]: 3 }, ...mixOf(a.slice(0, 5)) }));
  await startMix(page);
  await answer(page, 'missed');
  await expect.poll(async () => (await store(page)).fails[a[0]]).toBe(3);
  await answer(page, 'known');
  await expect.poll(async () => Object.keys((await store(page)).fails).sort()).toEqual([a[0], a[2]].sort());
  await answer(page, 'shaky');
  await page.getByRole('button', { name: /^End/ }).click();
  expect((await store(page)).fails).toEqual({ [a[0]]: 3, [a[2]]: 3 });
  await openById(page, a[0]);
  await expect(page.locator('#reader .leech')).toContainText(leech(3));
});

test('FM19: in Learn Mark as known deletes fails, Shaky keeps it, pressing a pressed mark again deletes it', async ({ open }) => {
  const { page, a } = await openWith(open, a => ({ fails: { [a[0]]: 3, [a[1]]: 4 } }));
  await openById(page, a[0]);
  await page.locator('.known-btn').click();
  await expect.poll(async () => (await store(page)).fails).toEqual({ [a[1]]: 4 });
  await openById(page, a[1]);
  await expect(page.locator('#reader .leech')).toContainText(leech(4));
  await page.locator('.shaky-btn').click();
  expect((await store(page)).fails).toEqual({ [a[1]]: 4 });
  await page.locator('.shaky-btn').click();
  await expect.poll(async () => (await store(page)).fails ?? {}).toEqual({});
  await expect(page.locator('#reader .leech')).toHaveCount(0);
});

test('FM20: a note typed in the quiz banner is saved to notes and shows in Learn\'s note box', async ({ open }) => {
  const { page, a } = await openWith(open, a => ({ fails: { [a[0]]: 3 }, notes: { [a[0]]: 'saved earlier' }, ...mixOf(a.slice(0, 5)) }));
  await startMix(page);
  await reveal(page, 'button');
  const box = page.locator('#quiz .leech').getByRole('textbox', { name: 'My note', exact: true });
  await expect(box).toHaveValue('saved earlier');
  await box.fill('in my own words');
  await expect.poll(async () => (await store(page)).notes[a[0]]).toBe('in my own words');
  await page.getByRole('button', { name: /^End/ }).click();
  await openById(page, a[0]);
  await expect(page.locator('#reader').getByRole('textbox', { name: 'My note', exact: true })).toHaveValue('in my own words');
});

test('FM21: a mock interview shows no banner on a question with fails 3, and still counts and clears fails and sure', async ({ open }) => {
  const pw = topicRows.filter(t => t.file === '01-playwright').map(t => t.id);
  const page = await open({ time: NOW, seed: { [KEY]: progress({ missed: marks(pw), sure: marks(pw), fails: Object.fromEntries(pw.map(i => [i, 3])) }) } });
  await openSetup(page);
  await modeBtn(page, 'mock').click();
  await chip(page, 'Playwright').click();
  await sizeBtn(page, '10').click();
  await startBtn(page).click();
  await expect(page.getByRole('timer', { name: 'Time on this question', exact: true })).toBeVisible();
  const first = await askedId(page);
  await expect(page.locator('.leech')).toHaveCount(0);
  await page.getByRole('button', { name: 'Show answer Space', exact: true }).click();
  await expect(page.locator('.leech')).toHaveCount(0);
  await ratingButton(page, 'missed').click();
  await expect.poll(() => askedId(page)).not.toBe(first);
  const second = await askedId(page);
  await page.getByRole('button', { name: 'Show answer Space', exact: true }).click();
  await expect(page.locator('.leech')).toHaveCount(0);
  await ratingButton(page, 'known').click();
  await expect.poll(async () => (await store(page)).fails[first]).toBe(4);
  const s = await store(page);
  expect(s.fails[second]).toBeUndefined();
  expect((s.sure ?? {})[first], 'Didn\'t know without a pick clears sure').toBeUndefined();
  expect((s.sure ?? {})[second]).toBeUndefined();
  expect(Object.keys(s.fails)).toHaveLength(pw.length - 1);
});

test('FM22: deleting an own card removes its sure and fails entries and keeps the other card\'s', async ({ open }) => {
  const page = await open({ time: NOW, seed: { [KEY]: progress({
    cards: { u001: card('First?', 'a'), u002: card('Second?', 'b') },
    missed: marks(['u001', 'u002']), sure: marks(['u001', 'u002']), fails: { u001: 4, u002: 3 },
  }) } });
  await goTo(page, 'learn', 'my-cards');
  await expect(page.getByRole('button', { name: 'Delete card', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Delete card', exact: true }).click();
  await page.getByRole('button', { name: 'Yes, delete', exact: true }).click();
  await expect.poll(async () => Object.keys((await store(page)).cards)).toHaveLength(1);
  const s = await store(page);
  const left = Object.keys(s.cards)[0];
  expect(Object.keys(s.sure ?? {})).toEqual([left]);
  expect(Object.keys(s.fails ?? {})).toEqual([left]);
});

test('Review (21, 22): filters in the spec order; Was sure and Keeps slipping list their questions with their tags; All lists a fails-only row', async ({ open }) => {
  const { page, a } = await openWith(open, a => ({
    missed: marks([a[0], a[1]]), sure: { [a[0]]: 1 }, fails: { [a[2]]: 3, [a[3]]: 2, [a[1]]: 5 }, notes: { [a[4]]: 'n' },
  }));
  await goTo(page, 'review');
  const review = page.locator('#review');
  await expect(review.locator('button[aria-pressed]')).toHaveText(['All', 'Due', 'Shaky', "Didn't know", 'With note', 'Was sure', 'Keeps slipping']);
  await expect(review.getByRole('button', { name: 'All', exact: true })).toHaveAttribute('aria-pressed', 'true');
  expect((await rowIds(page)).sort()).toEqual([a[0], a[1], a[2], a[4]].sort());      // a[3] has fails 2: not listed
  await review.getByRole('button', { name: 'Was sure', exact: true }).click();
  expect(await rowIds(page)).toEqual([a[0]]);
  await expect(page.locator('.rq-row .tag').filter({ hasText: 'Was sure' })).toHaveCount(1);
  await review.getByRole('button', { name: 'Keeps slipping', exact: true }).click();
  expect((await rowIds(page)).sort()).toEqual([a[1], a[2]].sort());
  await expect(page.locator('.rq-row .tag').filter({ hasText: 'Keeps slipping' })).toHaveCount(2);
  await expect(page.locator(`.rq-row[data-id="${a[2]}"] .tag`)).toHaveText(['Keeps slipping']);
  await review.getByRole('button', { name: 'All', exact: true }).click();
  await expect(page.locator(`.rq-row[data-id="${a[0]}"] .tag`).filter({ hasText: 'Was sure' })).toHaveCount(1);
});

// =====================================================================================================
// 23 Backlog (FM23 to FM27)
// =====================================================================================================

test('FM23: N equal to G shows no offer; N = G + 1 shows it with that N, after the goal controls', async ({ open }) => {
  const { page, a } = await openWith(open, a => backlogProgress(a, BL.slice(0, G)));
  await expect(page.getByRole('combobox', { name: 'Daily goal', exact: true })).toBeVisible();
  await expect(page.locator('#backlog')).toBeHidden();
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY, progress(backlogProgress(a, BL.slice(0, G + 1)))]);
  await reload(page);
  const offer = page.locator('#today #backlog');
  await expect(offer).toContainText(backlogText(G + 1, 2));
  await expect(offer.locator('#spread-btn')).toHaveAccessibleName('Spread them');
  expect(await page.evaluate(() => !!(document.getElementById('mix-size')!.compareDocumentPosition(document.getElementById('backlog')!) & Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
  expect(await page.evaluate(() => document.querySelector('#home button')!.id)).toBe('mix-start');
});

test('FM24: Spread them with no date gives weakest first the nearer days, G a day; box, last, was, marks and the mix stay', async ({ open }) => {
  const { page, a } = await openWith(open, a => backlogProgress(a));
  expect(weakestFirst(BL).map(e => e.p), 'the data tells the two orders apart').not.toEqual(oldestFirst(BL).map(e => e.p));
  const before = await store(page);
  await expect(page.locator('#backlog')).toContainText(backlogText(12, 3));
  await expect(page.locator('#tab-review .badge')).toHaveText('14');
  await page.getByRole('button', { name: 'Spread them', exact: true }).click();
  await expect(page.locator('#backlog')).toHaveText(/^Spread 12 reviews over the next 3 days\.$/);
  await expect(page.getByRole('button', { name: 'Spread them', exact: true })).toBeHidden();
  await expect(page.locator('#tab-review .badge')).toHaveText('2');
  const s = await store(page);
  weakestFirst(BL).forEach((e, i) => {
    const old = before.srs[a[e.p]];
    expect(s.srs[a[e.p]], `question at ${e.p}`).toEqual({ box: old.box, last: old.last, due: D(1 + Math.floor(i / G)) });
  });
  expect(s.srs[a[0]]).toEqual(before.srs[a[0]]);
  expect(s.srs[a[1]]).toEqual(before.srs[a[1]]);
  expect(s.mix).toEqual(before.mix);
  for (const k of ['known', 'shaky', 'missed', 'sure', 'fails', 'notes']) expect(s[k] ?? {}, k).toEqual(before[k] ?? {});
});

test('FM25: interview in 3 days: 2 free days, D = 2, P = ceil(N / 2), nothing due after the day before', async ({ open }) => {
  const { page, a } = await openWith(open, a => backlogProgress(a, BL, { exam: D(3) }));
  await expect(page.locator('#backlog')).toContainText(backlogText(12, 2));
  await page.getByRole('button', { name: 'Spread them', exact: true }).click();
  await expect(page.locator('#backlog')).toHaveText(/^Spread 12 reviews over the next 2 days\.$/);
  const s = await store(page);
  weakestFirst(BL).forEach((e, i) => expect(s.srs[a[e.p]].due, `question at ${e.p}`).toBe(D(1 + Math.floor(i / 6))));
  for (const e of BL) expect(s.srs[a[e.p]].due <= D(2)).toBe(true);
});

test('FM25: interview in 2 days leaves one free day, written "1 day", and all of N land on tomorrow', async ({ open }) => {
  const { page, a } = await openWith(open, a => backlogProgress(a, BL, { exam: D(2) }));
  await expect(page.locator('#backlog')).toContainText(backlogText(12, 1));
  await page.getByRole('button', { name: 'Spread them', exact: true }).click();
  await expect(page.locator('#backlog')).toHaveText(/^Spread 12 reviews over the next 1 days?\.$/);
  const s = await store(page);
  for (const e of BL) expect(s.srs[a[e.p]].due).toBe(D(1));
});

for (const [name, off] of [['tomorrow', 1], ['today', 0]] as const) {
  test(`FM26: interview ${name}: no offer`, async ({ open }) => {
    const { page } = await openWith(open, a => backlogProgress(a, BL, { exam: D(off) }));
    await expect(page.locator('#mix-start')).toBeVisible();
    await expect(page.locator('#backlog')).toBeHidden();
    await expect(page.getByRole('button', { name: 'Spread them', exact: true })).toHaveCount(0);
  });
}

test('FM26: an interview 5 days ago counts as no date: the offer spreads over D = ceil(N / G) days', async ({ open }) => {
  const { page, a } = await openWith(open, a => backlogProgress(a, BL, { exam: D(-5) }));
  await expect(page.locator('#backlog')).toContainText(backlogText(12, 3));
  await page.getByRole('button', { name: 'Spread them', exact: true }).click();
  const s = await store(page);
  weakestFirst(BL).forEach((e, i) => expect(s.srs[a[e.p]].due).toBe(D(1 + Math.floor(i / G))));
});

test('FM27: a pulled entry (with was) is spread, and clearing the interview date puts its due back to was', async ({ open }) => {
  const list = BL.slice(0, 6).map(e => ({ ...e, box: Math.max(e.box, 1) }));
  const pulled: Bl = { p: 50, box: 0, due: -2 };
  const { page, a } = await openWith(open, a => {
    const p = backlogProgress(a, [pulled, ...list], { exam: D(10) }) as Record<string, any>;
    p.srs[a[pulled.p]] = { box: 0, last: D(-12), due: D(-2), was: D(30) };
    return p;
  });
  await expect(page.locator('#backlog')).toContainText(backlogText(7, 2));
  await page.getByRole('button', { name: 'Spread them', exact: true }).click();
  await expect(page.locator('#backlog')).toHaveText(/^Spread 7 reviews over the next 2 days\.$/);
  let s = await store(page);
  expect(s.srs[a[pulled.p]]).toEqual({ box: 0, last: D(-12), due: D(1), was: D(30) });
  const others = list.map(e => s.srs[a[e.p]].due);
  await page.getByRole('button', { name: 'Clear', exact: true }).click();
  await expect(page.locator('#exam-line')).toHaveText('No interview date set');
  await expect.poll(async () => (await store(page)).srs[a[pulled.p]]).toEqual({ box: 0, last: D(-12), due: D(30) });
  s = await store(page);
  expect(list.map(e => s.srs[a[e.p]].due)).toEqual(others);
});

// =====================================================================================================
// 24 Study plans (FM28 to FM32)
// =====================================================================================================

test('FM28: the start buttons name the plans with the bank counts', async ({ open }) => {
  const page = await open({ time: NOW });
  const nf = (n: number) => n.toLocaleString('en-US');
  await expect(page.locator('#plan')).toHaveAttribute('aria-label', 'Study plan');
  await expect(page.locator('#plan-7')).toHaveText(`1 week: Core, ${nf(PLAN_SCOPE[7].length)} questions`);
  await expect(page.locator('#plan-30')).toHaveText(`1 month: Core + Standard, ${nf(PLAN_SCOPE[30].length)} questions`);
  await expect(page.locator('#plan-90')).toHaveText(`3 months: everything, ${nf(PLAN_SCOPE[90].length)} questions`);
  expect(await page.evaluate(() => {
    const el = (id: string) => document.getElementById(id)!;
    return !!(el('today').compareDocumentPosition(el('plan')) & Node.DOCUMENT_POSITION_FOLLOWING)
      && !!(el('plan').compareDocumentPosition(document.querySelector('.topic')!) & Node.DOCUMENT_POSITION_FOLLOWING);
  })).toBe(true);
  expect((await bankData(page)).length, 'the page holds the bank the tests count').toBe(topicRows.length);
});

for (const len of LENS) {
  test(`FM28: starting the ${len}-day plan saves len, start and the seen count of its scope; every line follows the rules`, async ({ open }) => {
    const m = marked({
      known: [...pickTier('Core', 0, 12), ...pickTier('Standard', 0, 8), ...pickTier('Niche', 0, 6)],
      shaky: [...pickTier('Core', 12, 3), ...pickTier('Standard', 8, 4)],
      missed: pickTier('Core', 15, 2),
      srsOnly: [...pickTier('Core', 17, 2), ...pickTier('Niche', 6, 1)],
      notesOnly: pickTier('Core', 19, 3),                                        // a note alone is not seen
    });
    const { page } = await openWith(open, () => ({ ...m.p, cards: { u001: card('Mine?') }, ...{ known: { ...m.p.known, u001: 1 } } }));
    const base = planModel(len, 0, 0, m.seen, m.known).S;
    await expect(page.locator('#plan-title')).toBeHidden();
    await page.locator(`#plan-${len}`).click();
    await expect.poll(async () => (await store(page)).plan).toEqual({ len, start: D(0), base });
    await expectPlan(page, planModel(len, 0, base, m.seen, m.known));
    await expect(page.locator('#plan-title')).toHaveText(`${TITLE[len]}, day 1 of ${len}`);
    await expect(page.locator(`#plan-${len}`)).toBeHidden();
  });
}

test('FM28: Stop the plan sets plan to null and changes nothing else; there is no confirm', async ({ open }) => {
  const { page } = await openWith(open, a => ({ known: marks([a[0], a[1]]), notes: { [a[2]]: 'n' }, plan: { len: 30, start: D(-2), base: 1 } }));
  const before = await store(page);
  await page.getByRole('button', { name: 'Stop the plan', exact: true }).click();
  await expect(page.locator('#plan-title')).toBeHidden();
  await expect(page.locator('#plan-30')).toBeVisible();
  const s = await store(page);
  expect(s.plan ?? null).toBeNull();
  expect({ ...s, plan: null }).toEqual({ ...before, plan: null });
});

// Behind, on track and ahead against a 30-day plan on day 10, base 50.
{
  const base = 50, startOff = -9;
  const E = planModel(30, startOff, base, [], []).E;
  const cases: [string, number][] = [['on track', E], ['behind by 3', E - 3], ['ahead by 7', E + 7]];
  for (const [name, S] of cases) {
    test(`FM32: ${name} gives the matching #plan-status and pace`, async ({ open }) => {
      const sc = PLAN_SCOPE[30];
      const known = sc.slice(0, S - 10), shaky = sc.slice(S - 10, S);
      const niche = pickTier('Niche', 0, 5);                                       // outside the scope: never counted
      const { page } = await openWith(open, () => ({ known: marks([...known, ...niche]), shaky: marks(shaky), plan: { len: 30, start: D(startOff), base } }));
      const m = planModel(30, startOff, base, [...known, ...shaky], known);
      expect(m.S).toBe(S);
      await expectPlan(page, m);
      await expect(page.locator('#plan-title')).toHaveText(`1-month plan: Core + Standard, day 10 of 30`);
    });
  }
}

test('FM29: with the clock moved back before start, D is 1 and the page does not crash', async ({ open }) => {
  const m = marked({ known: pickTier('Core', 0, 20) });
  const { page } = await openWith(open, () => m.p);
  await page.locator('#plan-7').click();
  await expect(page.locator('#plan-title')).toHaveText(`${TITLE[7]}, day 1 of 7`);
  await page.clock.setSystemTime(addDays(NOW, -3));
  await goTo(page, 'review');
  await goTo(page, 'home');
  await expectPlan(page, planModel(7, 0, planModel(7, 0, 0, m.seen, m.known).S, m.seen, m.known, -3));
  await expect(page.locator('#plan-title')).toHaveText(`${TITLE[7]}, day 1 of 7`);
});

test('FM30: the last day is still day 7 of 7; the day after shows the ended text and the three start buttons, and a new plan replaces the old', async ({ open }) => {
  const m = marked({ known: pickTier('Core', 0, 30), shaky: pickTier('Core', 30, 5), srsOnly: pickTier('Standard', 0, 4) });
  const last = await openWith(open, () => ({ ...m.p, plan: { len: 7, start: D(-6), base: 0 } }));
  await expect(last.page.locator('#plan-title')).toHaveText(`${TITLE[7]}, day 7 of 7`);
  await last.page.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY, progress({ ...m.p, plan: { len: 7, start: D(-7), base: 0 } })]);
  await reload(last.page);
  const page = last.page;
  const ended = planModel(7, -7, 0, m.seen, m.known);
  expect(ended.title).toBe(`The plan ended on ${longDay(-1)}: ${ended.S} of ${ended.N} seen, ${ended.K} known.`);
  await expect(page.locator('#plan-title')).toHaveText(ended.title);
  for (const id of ['#plan-7', '#plan-30', '#plan-90']) await expect(page.locator(id)).toBeVisible();
  await page.locator('#plan-30').click();
  await expect.poll(async () => (await store(page)).plan?.len).toBe(30);
  const s = await store(page);
  expect(s.plan.start).toBe(D(0));
  expect(s.plan.base).toBe(planModel(30, 0, 0, m.seen, m.known).S);
  await expect(page.locator('#plan-title')).toHaveText(`${TITLE[30]}, day 1 of 30`);
});

test('FM31: with every question in scope seen, #plan-pace is hidden', async ({ open }) => {
  const core = PLAN_SCOPE[7];
  const { page } = await openWith(open, () => ({ known: marks(core.slice(0, core.length - 5)), shaky: marks(core.slice(-5)), plan: { len: 7, start: D(-2), base: 0 } }));
  const m = planModel(7, -2, 0, core, core.slice(0, core.length - 5));
  expect(m.pace).toBeNull();
  await expectPlan(page, m);
  await expect(page.locator('#plan-status')).toHaveText(/ahead of plan/);
});

// docs/phase20-spec.md FM129: the plan end and the plan pace stay day first in a US-English browser. NOW is 2026-01-15.
test.describe('FM129: a US-English browser', () => {
  test.use({ locale: 'en-US' });
  test('FM129: the ended plan names its last day as "D Month YYYY"', async ({ open }) => {
    const m = marked({ known: pickTier('Core', 0, 30), shaky: pickTier('Core', 30, 5) });
    const { page } = await openWith(open, () => ({ ...m.p, plan: { len: 7, start: D(-7), base: 0 } }));
    await expect(page.locator('#plan-title')).toHaveText(/^The plan ended on 14 January 2026: \d+ of \d+ seen, \d+ known\.$/);
  });
  test('FM129: the plan pace names the finish day as "D Month YYYY"', async ({ open }) => {
    const m = marked({ known: pickTier('Core', 0, 20) });
    const { page } = await openWith(open, () => ({ ...m.p, plan: { len: 7, start: D(-2), base: 0 } }));
    await expect(page.locator('#plan-pace')).toHaveText(/^To finish by 19 January 2026: \d+ new questions? a day$/);
  });
});

// =====================================================================================================
// Screen and contrast (FM33, FM34)
// =====================================================================================================

test('FM33: on a 390 px screen the Review filters, the confidence group, the quiz banner, #backlog and #plan cause no sideways scroll @narrow', { tag: '@narrow' }, async ({ open, fitsScreen }) => {
  const { page } = await openWith(open, a => backlogProgress(a, BL, {
    fails: { [a[0]]: 3 }, plan: { len: 30, start: D(-3), base: 10 },
  }));
  await expect(page.locator('#backlog')).toBeVisible();
  await expect(page.locator('#plan-title')).toBeVisible();
  await expect(page.locator('#plan-status')).toBeVisible();
  await fitsScreen();
  await goTo(page, 'review');
  await expect(page.locator('#review').getByRole('button', { name: 'Keeps slipping', exact: true })).toBeVisible();
  await expect(page.locator('#review').getByRole('button', { name: 'Was sure', exact: true })).toBeVisible();
  await fitsScreen();
  await goTo(page, 'home');
  await startMix(page);
  await expect(conf(page)).toBeVisible();
  await fitsScreen();
  await reveal(page, 'Sure');
  await expect(page.locator('#quiz .leech')).toBeVisible();
  await fitsScreen();
});

// The contrast of the text in the elements under `selector` against the colours behind it (the nearest opaque background, with translucent layers blended).
const lowestContrast = (page: Page, selector: string) => page.locator(selector).first().evaluate(root => {
  const parse = (c: string) => { const n = (c.match(/[\d.]+/g) ?? []).map(Number); return { rgb: n.slice(0, 3), a: n.length > 3 ? n[3] : 1 }; };
  const lin = (v: number) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
  const lum = (c: number[]) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
  const mix = (top: { rgb: number[]; a: number }, under: number[]) => top.rgb.map((v, i) => v * top.a + under[i] * (1 - top.a));
  const behind = (el: Element) => {
    const layers: { rgb: number[]; a: number }[] = [];
    let base = [255, 255, 255];
    for (let n: Element | null = el; n; n = n.parentElement) {
      const c = parse(getComputedStyle(n).backgroundColor);
      if (c.a > 0) layers.push(c);
      if (c.a >= 0.99) break;
    }
    for (const l of layers.reverse()) base = mix(l, base);
    return base;
  };
  const withText = [root, ...root.querySelectorAll('*')].filter(e => [...e.childNodes].some(n => n.nodeType === 3 && n.textContent!.trim()));
  let lowest = Infinity;
  for (const e of withText) {
    const bg = behind(e);
    const fg = mix(parse(getComputedStyle(e).color), bg);
    const [hi, lo] = [lum(fg), lum(bg)].sort((x, y) => y - x);
    lowest = Math.min(lowest, (hi + 0.05) / (lo + 0.05));
  }
  return { lowest, checked: withText.length };
});

const themes: [string, string | null, 'light' | 'dark'][] = [
  ['Light', 'light', 'dark'], ['Dark', 'dark', 'light'], ['no saved choice on a dark system', null, 'dark'], ['no saved choice on a light system', null, 'light'],
];
for (const [name, choice, system] of themes) {
  test(`FM34: #plan-line, #plan-status (behind, on track, ahead) and #backlog reach 4.5:1 in ${name}`, async ({ open }) => {
    const sc = PLAN_SCOPE[30];
    const E = planModel(30, -9, 50, [], []).E;
    const extra: Record<string, string> = choice ? { 'qa-bank-theme': choice } : {};
    const { page } = await openWith(open, a => backlogProgress(a), extra);
    await page.emulateMedia({ colorScheme: system });
    await reload(page);  // the system's theme is read when the page opens
    await expect(page.locator('#backlog')).toBeVisible();
    const backlog = await lowestContrast(page, '#backlog');
    expect(backlog.checked).toBeGreaterThan(0);
    expect(backlog.lowest, '#backlog').toBeGreaterThanOrEqual(4.5);
    for (const S of [E - 3, E, E + 7]) {
      const p = { known: marks(sc.slice(0, S)), plan: { len: 30, start: D(-9), base: 50 } };
      await page.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY, progress(p)]);
      await reload(page);
      await expect(page.locator('#plan-status')).toBeVisible();
      for (const sel of ['#plan-line', '#plan-status']) {
        const c = await lowestContrast(page, sel);
        expect(c.checked, sel).toBeGreaterThan(0);
        expect(c.lowest, `${sel} with ${S} seen in ${name}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
}
