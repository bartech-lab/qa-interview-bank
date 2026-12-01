import { test as base, expect, chromium, type Page } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import os from 'node:os';

// QIB_PAGE points the tests at another built page, for example a copy from before a change, to watch new tests fail.
export const PAGE_URL = pathToFileURL(path.resolve(process.env.QIB_PAGE || 'dist/index.html')).href;

// The page unpacks its questions after load and sets <html data-ready="1"> once home is drawn (docs/phase3-spec.md).
// Pages built before phase 3 have no packed parts and are ready at load.
export const ready = (page: Page) => page.waitForFunction(() => document.documentElement.dataset.ready === '1' || !document.getElementById('pack-data'));
// goto and reload that wait for the ready flag.
export async function load(page: Page, url = PAGE_URL) { await page.goto(url); await ready(page); }
export async function reload(page: Page) { await page.reload(); await ready(page); }
// Writes localStorage entries from the page, then reloads. Under load Chromium can reload before a write made just before it
// is kept (seen 1 in 80 runs: the page drew as if nothing was seeded), so a marker written last is checked after the reload
// and the write is repeated when it is missing. The marker is removed again.
const SEED_MARK = 'qib-seed-mark';
export async function seedAndReload(page: Page, entries: Record<string, string>) {
  for (let i = 0; i < 3; i++) {
    const mark = `${Date.now()}-${i}`;
    await page.evaluate(([e, k, m]) => { for (const [x, y] of Object.entries(e)) localStorage.setItem(x, y); localStorage.setItem(k, m); }, [entries, SEED_MARK, mark] as const);
    await reload(page);
    const kept = await page.evaluate(([k, m]) => { const ok = localStorage.getItem(k) === m; localStorage.removeItem(k); return ok; }, [SEED_MARK, mark] as const);
    if (kept) return;
    if (process.env.QIB_SEED_LOG) console.log(`seedAndReload: the write was lost across the reload, retry ${i + 1}`);
  }
  throw new Error('seedAndReload: the seeded storage did not survive 3 reloads');
}

export type OpenOpts = {
  time?: Date;                       // page.clock.install before goto
  seed?: Record<string, string>;     // localStorage entries written from the page after the first load; the page then reloads
  fullStorage?: boolean;             // setItem throws QuotaExceededError while window.__full is true
  blockRead?: boolean;               // getItem throws SecurityError (storage blocked)
};
type Fixtures = {
  bank: Page;
  fitsScreen: () => Promise<void>;
  secondTab: Page;
  open: (o?: OpenOpts) => Promise<Page>;
  watched: Page;
};

function watch(page: Page, problems: string[]) {
  page.on('pageerror', e => problems.push('page error: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') problems.push('console error: ' + m.text()); });
  page.on('dialog', d => { problems.push('browser dialog: ' + d.type()); void d.dismiss(); });
}

// Opens the built page from file:// (the way people use it) and fails the test on any page error,
// console error or browser dialog.
export const test = base.extend<Fixtures>({
  bank: async ({ page }, use) => {
    const problems: string[] = [];
    page.on('pageerror', e => problems.push('page error: ' + e.message));
    page.on('console', m => { if (m.type() === 'error') problems.push('console error: ' + m.text()); });
    page.on('dialog', d => { problems.push('browser dialog: ' + d.type()); void d.dismiss(); });
    await load(page);
    await use(page);
    expect(problems, 'errors on the page').toEqual([]);
  },
  // A second tab of the same file in the same browser context as `bank`; closed after the test.
  secondTab: async ({ bank }, use) => {
    const problems: string[] = [];
    const tab = await bank.context().newPage();
    watch(tab, problems);
    await load(tab);
    await use(tab);
    await tab.close();
    expect(problems, 'errors on the second tab').toEqual([]);
  },
  // Opens the page with a controlled clock, seeded storage, or broken storage; same error checks as `bank`.
  open: async ({ page }, use) => {
    const problems: string[] = [];
    watch(page, problems);
    await use(async (o = {}) => {
      if (o.time) await page.clock.install({ time: o.time });
      if (o.fullStorage) {
        await page.addInitScript(() => {
          const w = window as unknown as { __full: boolean };
          w.__full = false;
          const orig = Storage.prototype.setItem;
          Storage.prototype.setItem = function (this: Storage, k: string, v: string) {
            if (w.__full) throw new DOMException('full', 'QuotaExceededError');
            return orig.call(this, k, v);
          };
        });
      }
      if (o.blockRead) {
        await page.addInitScript(() => {
          Storage.prototype.getItem = function () { throw new DOMException('blocked', 'SecurityError'); };
        });
      }
      await load(page);
      // Seed by writing storage from the page, then reload: Firefox refuses localStorage inside an init script on file://.
      if (o.seed) {
        await seedAndReload(page, o.seed);
      }
      return page;
    });
    expect(problems, 'errors on the page').toEqual([]);
  },
  // The page with the same error checks as `bank`, but not opened yet: the test adds init scripts, then calls load(page).
  watched: async ({ page }, use) => {
    const problems: string[] = [];
    watch(page, problems);
    await use(page);
    // Firefox logs a failed gzip read itself when a test corrupts a packed part on purpose; that is the browser, not the page.
    expect(problems.filter(p => !/ReadableStream|incorrect header check/.test(p)), 'errors on the page').toEqual([]);
  },
  fitsScreen: async ({ page }, use) => {
    await use(async () => {
      const wider = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      expect(wider, 'page is wider than the screen').toBe(false);
    });
  },
});
export { expect };

// ---- helpers shared by the phase 2 tests ----
export type Q = { id: string; file: string; topic: string; section: string; q: string; body: string; tier: 'Core' | 'Standard' | 'Niche' };

export const pad = (n: number) => String(n).padStart(2, '0');
export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, d.getHours(), d.getMinutes());

// The long date as the page writes it, built from the parts with a fixed month list (never Intl, so a test does not share the page's formatter).
export const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export type Lang = 'en-GB' | 'en-US';
export const longDate = (day: string, lang: Lang = 'en-GB') => {
  const [y, m, d] = day.split('-').map(Number);
  return lang === 'en-US' ? `${MONTH_NAMES[m - 1]} ${d}, ${y}` : `${d} ${MONTH_NAMES[m - 1]} ${y}`;
};
// The #exam-line text of docs/phase20-spec.md for the day `day`, which is `n` days from today (null: no date set).
export const examLine = (day: string | null, n: number | null, lang: Lang = 'en-GB') =>
  day === null || n === null ? 'No interview date set'
    : n < 0 ? `The interview on ${longDate(day, lang)} has passed`
      : n === 0 ? `Interview today, ${longDate(day, lang)}`
        : n === 1 ? `Interview tomorrow, ${longDate(day, lang)}`
          : `Interview on ${longDate(day, lang)}, in ${n} days`;

export const raw = (page: Page) => page.evaluate(() => localStorage.getItem('qa-bank'));
export const saved = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('qa-bank') || '{}'));
export const store = (page: Page, key: string) => page.evaluate(k => localStorage.getItem(k), key);

export async function bankData(page: Page): Promise<Q[]> {
  // Pages before phase 3 keep the questions in #data; later pages unpack them into the global Q.
  const rows: Omit<Q, 'tier'>[] = await page.evaluate(() => {
    const el = document.getElementById('data');
    if (el) return JSON.parse(el.textContent!);
    return (window as unknown as { eval: (s: string) => Omit<Q, 'tier'>[] }).eval('Q').map(({ id, file, topic, section, q, body }) => ({ id, file, topic, section, q, body }));
  });
  return rows.map(r => ({ ...r, tier: (/\| (Core|Standard|Niche) \|/.exec(r.body)?.[1] ?? 'Standard') as Q['tier'] }));
}

type Win = { go: (v: string, a?: string) => void };
export const goTo = (page: Page, view: string, arg?: string) =>
  page.evaluate(([v, a]) => (window as unknown as Win).go(v, a), [view, arg] as [string, string | undefined]);

export async function currentId(page: Page): Promise<string | null> {
  const href = await page.getByRole('link', { name: 'Report a problem with this answer' }).first().getAttribute('href');
  return href ? /^\[(q\d+)\]/.exec(new URL(href).searchParams.get('title') || '')?.[1] ?? null : null;
}

// Opens the Learn view on one question directly: its topic, then pick(index). Faster than openQuestion.
export async function openById(page: Page, id: string) {
  await page.evaluate(id => (window as unknown as { eval: (s: string) => (id: string) => void }).eval('(id) => { const q = Q.find(x => x.id === id); go("learn", q.file); pick(q.i); }')(id), id);
}

// Opens the Learn view on one question through the UI (topic file, then Next until the id matches).
export async function openQuestion(page: Page, id: string) {
  const q = (await bankData(page)).find(x => x.id === id)!;
  await goTo(page, 'learn', q.file);
  for (let i = 0; i < 400; i++) {
    if ((await currentId(page)) === id) return;
    await page.getByRole('button', { name: 'Next →' }).click();
  }
  throw new Error('could not reach ' + id);
}

export const progress = (p: Record<string, unknown> = {}) =>
  JSON.stringify({ v: 2, known: {}, shaky: {}, missed: {}, notes: {}, code: {}, srs: {}, exam: null, backup: null, ...p });
export const marks = (ids: string[]) => Object.fromEntries(ids.map(i => [i, 1]));

export const ratingButton = (page: Page, how: 'missed' | 'shaky' | 'known') =>
  page.getByRole('button', { name: how === 'missed' ? /Didn['’]t know/ : how === 'shaky' ? /Shaky/ : /Knew it/ });

export async function rateOne(page: Page, how: 'missed' | 'shaky' | 'known', by: 'click' | 'key' = 'click') {
  await page.getByRole('button', { name: /Show answer/ }).click();
  if (by === 'key') await page.keyboard.press({ missed: '1', shaky: '2', known: '3' }[how]);
  else await ratingButton(page, how).click();
}

// Rates every question the running quiz still offers; returns how many it rated.
export async function rateAll(page: Page, how: 'missed' | 'shaky' | 'known' = 'known'): Promise<number> {
  let n = 0;
  while (n < 80) {
    try { await page.getByRole('button', { name: /Show answer/ }).click({ timeout: 1500 }); } catch { break; }
    await ratingButton(page, how).click();
    n++;
  }
  return n;
}

export const quizThese = (page: Page) => page.getByRole('button', { name: /Quiz these \d+/ });
export const rowIds = (page: Page) => page.locator('.rq-row').evaluateAll(els => els.map(e => e.getAttribute('data-id')));
export const importFile = (o: unknown) => ({ name: 'progress.json', mimeType: 'application/json', buffer: Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)) });
export const exportFile = (progressObj: unknown, exported = '2026-01-10T10:00:00.000Z') =>
  ({ app: 'qa-interview-bank', format: 1, exported, progress: progressObj });

// ---- phase 6: a small http server for the offline-copy tests (docs/phase6-spec.md, section 6) ----
import http from 'node:http';
import fs from 'node:fs';

export type Site = {
  url: string;                                          // http://127.0.0.1:<port>, the same after stop() and start()
  stop: () => Promise<void>;                            // the port refuses connections
  start: () => Promise<void>;                           // listens again on the same port
  swap: (o: { index?: string; sw?: (text: string) => string }) => void;  // a "new deploy": other index.html and sw.js text
};
const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png' };

// Serves the folder of the page under test (QIB_PAGE or dist/) with the caching headers GitHub Pages sends, so an
// implementation that trusts the HTTP cache shows an old page after a deploy. Closed in teardown.
export const testWithSite = test.extend<{ site: Site }>({
  site: async ({}, use) => {
    const root = path.dirname(path.resolve(process.env.QIB_PAGE || 'dist/index.html'));
    const over: { index?: string; sw?: (text: string) => string } = {};
    const sockets = new Set<import('node:net').Socket>();
    const make = () => {
      const s = http.createServer((req, res) => {
        const name = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\/+/, '') || 'index.html';
        const file = path.join(root, path.normalize(name));
        const headers = (ext: string) => ({ 'content-type': MIME[ext] || 'application/octet-stream', 'cache-control': 'max-age=600' });
        if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404, { 'content-type': 'text/plain' }); res.end('not found'); return; }
        const ext = path.extname(file);
        let body: Buffer | string = fs.readFileSync(file);
        if (name === 'index.html' && over.index !== undefined) body = over.index;
        if (name === 'sw.js' && over.sw) body = over.sw(body.toString('utf8'));
        res.writeHead(200, headers(ext));
        res.end(body);
      });
      s.on('connection', sock => { sockets.add(sock); sock.on('close', () => sockets.delete(sock)); });
      return s;
    };
    let server = make();
    await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
    const port = (server.address() as import('node:net').AddressInfo).port;
    const stop = () => new Promise<void>(r => { for (const s of sockets) s.destroy(); server.close(() => r()); });
    const site: Site = {
      url: `http://127.0.0.1:${port}`,
      stop,
      start: async () => { server = make(); await new Promise<void>(r => server.listen(port, '127.0.0.1', r)); },
      swap: o => { Object.assign(over, o); },
    };
    await use(site);
    await stop();
  },
});

// The site server plus a page of a persistent (not incognito) Chromium profile in a temp folder, as the install check needs.
// The browser opens and closes here, never in a test body; the folder is removed afterwards. Other browsers skip the test.
export const testWithProfile = testWithSite.extend<{ profilePage: Page }>({
  profilePage: async ({ browserName }, use) => {
    base.skip(browserName !== 'chromium', 'the install check is Chromium only');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qib-profile-'));
    // channel 'chromium' is the full browser: the headless shell never reports installability errors (it passes with no icons at all).
    const context = await chromium.launchPersistentContext(dir, { channel: 'chromium', headless: true });
    try {
      await use(context.pages()[0] ?? await context.newPage());
    } finally {
      await context.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  },
});
