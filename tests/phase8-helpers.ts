// Helpers for the phase 8 tests (docs/phase8-spec.md). They use only the page parts named in the spec, the older pages' parts
// the older specs name, and the question files in topics/.
import fs from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, addDays, ymd, bankData, marks } from './fixtures';
import { NOW, topicRows, openSetup, chip, sizeBtn, tierBtn, startBtn, seedWith } from './phase6-helpers';

// ---- days ----
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const longDayOf = (d: Date) => `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
export const D = (n: number) => ymd(addDays(NOW, n));                      // the day n days from NOW (2026-01-15)
export const dayText = (day: string) => { const [y, m, d] = day.split('-').map(Number); return `${d} ${MONTHS[m - 1]} ${y}`; };
export const levelOf = (n: number) => (n === 0 ? 0 : n <= 4 ? 1 : n <= 9 ? 2 : n <= 19 ? 3 : 4);
// The days the heatmap draws when today is `today`: 25 weeks of Monday-first columns before this week's Monday, then this week up to today.
export function heatDays(today: Date): string[] {
  const weekday = (today.getDay() + 6) % 7 + 1;                            // Monday 1 ... Sunday 7
  const first = addDays(today, -(weekday - 1) - 25 * 7);
  return Array.from({ length: 25 * 7 + weekday }, (_, i) => ymd(addDays(first, i)));
}

// ---- reading text ----
export const norm = (s: string) => s.replace(/[`*_]/g, '').replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim();
// Markdown to the text a reader sees: enough for the plain sentences the tests look for.
export const plain = (md: string) => norm(md.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1'));
// The leading run of ordinary characters of a text: safe to look for on the page whatever the markup around it.
export const prefixOf = (md: string, n = 45) => (/^[A-Za-z0-9 ,.'-]+/.exec(plain(md))?.[0] ?? '').slice(0, n).trim();

// ---- the bank, read from topics/ ----
export type FollowUp = { q: string; a: string };
export type PQ = { id: string; file: string; slug: string; tier: 'Core' | 'Standard' | 'Niche'; title: string; body: string; parts: Record<string, string>; followUps: FollowUp[] };
const MARK = /^\*\*([A-Za-z -]+):\*\*/;
function parts(lines: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  let key = '';
  for (const l of lines) {
    const m = MARK.exec(l);
    if (m) { key = m[1]; out[key] = l.slice(m[0].length).trim(); } else if (key) out[key] += '\n' + l;
  }
  return out;
}
function followUps(text: string | undefined): FollowUp[] {
  if (!text) return [];
  const items: string[] = [];
  for (const l of text.split('\n')) { if (l.startsWith('- ')) items.push(l.slice(2)); else if (items.length) items[items.length - 1] += '\n' + l; }
  return items.flatMap(it => { const m = /^\*(.+?)\*(?= |\n|$)\s*([\s\S]*)$/.exec(it); return m ? [{ q: m[1], a: m[2].trim() }] : []; });
}
// Every bank question in bank order: topic files in file order, questions in file order.
export const bankQ: PQ[] = (() => {
  const out: PQ[] = [];
  for (const f of fs.readdirSync('topics').filter(x => x.endsWith('.md')).sort()) {
    let cur: { title: string; lines: string[] } | null = null;
    const flush = () => {
      if (!cur) return;
      const body = cur.lines.join('\n'), m = /^Topic: (\S+) \| (Core|Standard|Niche) \| id: (q\d+)/m.exec(body)!;
      const p = parts(cur.lines);
      out.push({ id: m[3], file: f.replace(/\.md$/, ''), slug: m[1], tier: m[2] as PQ['tier'], title: cur.title, body, parts: p, followUps: followUps(p['Follow-ups']) });
    };
    for (const l of fs.readFileSync(path.join('topics', f), 'utf8').split('\n')) {
      if (l.startsWith('### ')) { flush(); cur = { title: l.slice(4).trim(), lines: [] }; } else if (l.startsWith('## ')) { flush(); cur = null; } else if (cur) cur.lines.push(l);
    }
    flush();
  }
  return out;
})();
export const byId = new Map(bankQ.map(q => [q.id, q]));
export const ALL = bankQ.map(q => q.id);
export const FILES = [...new Set(bankQ.map(q => q.file))];                 // topic order
export const inTier = (q: PQ, t: 'core' | 'std' | 'all') => (t === 'core' ? q.tier === 'Core' : t === 'std' ? q.tier !== 'Niche' : true);
export const scopeOf = (file: string) => bankQ.filter(q => q.file === file && q.tier !== 'Niche');
export const topicWord = (file: string) => file.replace(/^\d+-/, '');       // 04-sql-databases -> sql-databases
export const knownExcept = (keep: string[]) => marks(ALL.filter(i => !keep.includes(i)));
// What Learn's search looks in: the title and the shown answer, not the hidden Topic line.
// The page searches the shown text: the key-point block is not shown in Learn, so it is not searched (docs/phase18-spec.md).
export const searchText = (q: PQ) => `${q.title}\n${q.body.replace(/^Topic: .*$/m, '').replace(/^\*\*Key points:\*\*\n(?:- .*\n?)+/m, '')}`.toLowerCase();
// A question whose three follow-ups can be told apart on the page by plain text. Chosen from the bank, not by id.
const chainable = (q: PQ) => q.followUps.length === 3 && q.followUps.every(f => prefixOf(f.a, 60).length >= 15 && !/[[\\<&|]/.test(f.q) && !q.followUps.some(g => plain(g.q).includes(prefixOf(f.a, 60))));
export const CHAIN3 = bankQ.filter(q => q.file === '01-playwright' && q.tier === 'Core' && chainable(q)).slice(0, 3);   // q0004, q0018, q0019 today
export const NO_FU = bankQ.find(q => q.tier === 'Niche' && q.followUps.length === 0)!;                                // q0396 today

// ---- progress ----
export const entry = (box: number, dueOff: number) => ({ box, last: D(dueOff - 3), due: D(dueOff) });
export const seedOf = (p: Record<string, unknown>, extra: Record<string, string> = {}) => ({ ...seedWith(p), ...extra });
export const mixOf = (ids: string[], day = D(0)) => ({ mix: { day, ids }, mixSize: 5 });

// ---- the page's parts ----
export const showBtn = (p: Page) => p.getByRole('button', { name: /Show answer/ });
// Rating buttons by their visible names; the exam's map buttons are named "Question k, ..." and never start like this.
export const rate = (p: Page, how: 'missed' | 'shaky' | 'known') => p.getByRole('button', { name: how === 'missed' ? /^Didn['’]t know/ : how === 'shaky' ? /^Shaky/ : /^Knew it/ });
export async function press(page: Page, key: string) {   // a key aimed at the page, not at a focused button
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press(key);
}
export const topicNames = (p: Page) => p.locator('.topic .t-name').allInnerTexts();   // in topic order, from home
export async function askedId(page: Page): Promise<string> {
  const text = norm(await page.locator('#quiz').innerText());
  const all = await bankData(page);
  return all.filter(q => text.includes(norm(q.q))).sort((x, y) => y.q.length - x.q.length)[0].id;
}
// Rates every question of the running quiz round; returns the ids in the order asked.
export async function playRound(page: Page, how: 'missed' | 'shaky' | 'known' = 'shaky'): Promise<string[]> {
  const ids: string[] = [];
  for (let i = 0; i < 400; i++) {
    if (!(await showBtn(page).isVisible())) break;
    ids.push(await askedId(page));
    await showBtn(page).click();
    await rate(page, how).click();
  }
  return ids;
}

// ---- follow-up chain ----
export const chain = (p: Page) => p.locator('#quiz section.fu-chain');
export const showFu = (p: Page) => p.getByRole('button', { name: 'Show follow-up answer', exact: true });
// Steps through a chain of `fu`, checking each step against the question's own follow-ups.
export async function walkChain(page: Page, fu: FollowUp[]) {
  const n = fu.length;
  await expect(chain(page)).toHaveAttribute('aria-label', 'Follow-up questions');
  await expect(chain(page)).toHaveCount(1);
  await expect(page.locator('#quiz summary').filter({ hasText: 'Follow-up questions' })).toHaveCount(0);
  for (let k = 1; k <= n; k++) {
    await expect(chain(page).locator('.fu-step')).toHaveCount(k);
    await expect(page.locator('#fu-count')).toHaveText(`Follow-up ${k} of ${n}`);
    await expect(showFu(page)).toHaveCount(1);
    await expect(page.locator('#fu-done')).toHaveCount(0);
    const text = norm(await chain(page).innerText());
    expect(text, `follow-up ${k} question shows`).toContain(plain(fu[k - 1].q));
    for (let j = 1; j <= n; j++) {
      const shows = j < k;                                                 // answers of the steps already opened
      expect(text.includes(prefixOf(fu[j - 1].a, 60)), `answer ${j} at step ${k}`).toBe(shows);
    }
    await showFu(page).click();
  }
  await expect(showFu(page)).toHaveCount(0);
  await expect(page.locator('#fu-done')).toHaveText(/^That['’]s every follow-up\.$/);
  await expect(page.locator('#fu-count')).toHaveText(`Follow-up ${n} of ${n}`);
  expect(norm(await chain(page).innerText())).toContain(prefixOf(fu[n - 1].a, 60));
}

// ---- the timed exam ----
export const clockText = (p: Page) => p.locator('#tx-clock');
export const mapBtn = (p: Page, k: number) => p.locator('#tx-map button').nth(k - 1);
export const txFinish = (p: Page) => p.locator('#tx-finish');
// Opens the Quiz setup, picks Timed exam (and the other choices), starts, and waits for the clock.
export async function startExam(page: Page, o: { chips?: string[]; tier?: 'core' | 'std' | 'all'; size?: string; minutes?: 15 | 30 | 60 } = {}) {
  await openSetup(page);
  await page.locator('#mode-timed').click();
  for (const c of o.chips ?? []) await chip(page, c).click();
  await tierBtn(page, o.tier ?? 'all').click();
  await sizeBtn(page, o.size ?? 'All').click();
  if (o.minutes) await page.locator(`#tx-min-${o.minutes}`).click();
  await startBtn(page).click();
  await expect(clockText(page)).toBeVisible();
}
// The question the exam shows right now, found among `cands` by its title (read before the answer shows).
export type Cand = { id: string; text: string };
export const candOf = (id: string): Cand => ({ id, text: byId.get(id)!.title });
export async function shownId(page: Page, cands: Cand[]): Promise<string> {
  const text = norm(await page.locator('#quiz').innerText());
  return cands.filter(c => text.includes(norm(c.text))).sort((a, b) => b.text.length - a.text.length)[0].id;
}
// The ids in exam order: opens each map button once, then goes back to question 1. Run before any answer shows.
export async function examOrder(page: Page, cands: Cand[]): Promise<string[]> {
  const n = await page.locator('#tx-map button').count();
  const ids: string[] = [];
  for (let k = 1; k <= n; k++) { await mapBtn(page, k).click(); ids.push(await shownId(page, cands)); }
  await mapBtn(page, 1).click();
  return ids;
}
// Opens question k, shows its answer if it is not shown, and rates it.
export async function rateAt(page: Page, k: number, how: 'missed' | 'shaky' | 'known') {
  await mapBtn(page, k).click();
  if (await showBtn(page).isVisible()) await showBtn(page).click();
  await rate(page, how).click();
}
export const mapCurrent = (p: Page) => p.locator('#tx-map button').evaluateAll(els => els.map(e => e.getAttribute('aria-current')));
export async function expectMap(page: Page, names: string[], current: number) {
  const buttons = page.locator('#tx-map button');
  await expect(buttons).toHaveCount(names.length);
  for (let k = 1; k <= names.length; k++) await expect(buttons.nth(k - 1), `map button ${k}`).toHaveAccessibleName(`Question ${k}, ${names[k - 1]}`);
  expect(await mapCurrent(page)).toEqual(names.map((_, i) => (i + 1 === current ? 'true' : null)));
}
export const tableOf = (p: Page, sel: string) => p.locator(`${sel} tr`).evaluateAll(trs => trs.map(tr => [...(tr as HTMLTableRowElement).cells].map(c => (c.textContent ?? '').trim())));

// ---- print ----
// Replaces window.print with a counter before the page loads (headless Firefox blocks inside the real one; docs/phase8-spec.md).
export async function stubPrint(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __prints: number };
    w.__prints = 0;
    window.print = () => { w.__prints++; };
  });
}
export const prints = (p: Page) => p.evaluate(() => (window as unknown as { __prints: number }).__prints);

// ---- contrast ----
// The lowest contrast of the text in all elements matching `selector` (and their children) against the colours behind it.
export const lowestContrast = (page: Page, selector: string) => page.locator(selector).evaluateAll(roots => {
  // color-mix() computes to `color(srgb r g b / a)` with channels from 0 to 1
  const parse = (c: string) => { const n = (c.match(/[\d.]+/g) ?? []).map(Number), k = c.startsWith('color(srgb') ? 255 : 1; return { rgb: n.slice(0, 3).map(v => v * k), a: n.length > 3 ? n[3] : 1 }; };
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
  let lowest = Infinity, checked = 0;
  for (const root of roots) {
    const withText = [root, ...root.querySelectorAll('*')].filter(e => [...e.childNodes].some(n => n.nodeType === 3 && n.textContent!.trim()));
    for (const e of withText) {
      const bg = behind(e);
      const fg = mix(parse(getComputedStyle(e).color), bg);
      const [hi, lo] = [lum(fg), lum(bg)].sort((x, y) => y - x);
      lowest = Math.min(lowest, (hi + 0.05) / (lo + 0.05));
      checked++;
    }
  }
  return { lowest, checked };
});

export { topicRows };
