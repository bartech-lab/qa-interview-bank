// Phase 8, session B, idea 73: share a set of questions by link (docs/phase8-spec.md, "73 Share by link", failure modes 55 to 63,
// and the share parts of 71 and 72). Written from the spec, the older specs and the question files only.
// "FMn" is failure mode n of docs/phase8-spec.md.
import fs from 'node:fs';
import type { Page } from '@playwright/test';
import { test, expect, load, reload, PAGE_URL, quizThese, currentId, marks } from './fixtures';
import { card, seedWith } from './phase6-helpers';
import { ALL, byId, norm, plain, playRound, lowestContrast } from './phase8-helpers';

// A missing page part fails an action after 5 s with its locator named, not at the end of the test timeout.
test.use({ actionTimeout: 5_000 });

const SITE = 'https://bartech-lab.github.io/qa-interview-bank/';
const THEMES = ['light', 'dark'] as const;
const STATUS = /^(Link copied\.|Copy the link above\.)$/;

// ---- the link form of the spec: ids sorted by number, a run of two or more consecutive numbers as qAAAA-qBBBB ----
const num = (id: string) => Number(id.slice(1));
const idOf = (n: number) => 'q' + String(n).padStart(4, '0');
function linkForm(ids: string[]): string {
  const ns = [...new Set(ids.map(num))].sort((a, b) => a - b);
  const out: string[] = [];
  for (let i = 0; i < ns.length;) {
    let j = i;
    while (j + 1 < ns.length && ns[j + 1] === ns[j] + 1) j++;
    out.push(j > i ? `${idOf(ns[i])}-${idOf(ns[j])}` : idOf(ns[i]));
    i = j + 1;
  }
  return out.join(',');
}

// ---- parts of the page ----
const gsearch = (p: Page) => p.locator('#gsearch');
const shareBtn = (p: Page) => p.locator('#gsearch-share');
const shareLink = (p: Page) => p.getByRole('textbox', { name: 'Link to these questions', exact: true });
const shareStatus = (p: Page) => p.locator('#share-status');
const hashOf = (p: Page) => decodeURIComponent(new URL(p.url()).hash);
const sharedRows = (p: Page) => p.locator('#shared .rq-row[data-id]');
const sharedIds = (p: Page) => sharedRows(p).evaluateAll(els => els.map(e => e.getAttribute('data-id')!));
const bankIdsOfSearch = (p: Page) => p.locator('#gsearch-results .rq-row[data-id]').evaluateAll(els => els.map(e => e.getAttribute('data-id')!).filter(i => /^q\d+$/.test(i)));
const snapshot = (p: Page) => p.evaluate(() => JSON.stringify(Object.keys(localStorage).sort().map(k => [k, localStorage.getItem(k)])));
// A fresh load of the page at an address (a hop through about:blank, so the page reads the address on load and not on hashchange).
// Under load Chromium can lose this file's storage on that hop (FM63 "storage byte-identical" saw an empty store once in a
// full local run, 2026-11-30; seedAndReload in fixtures.ts guards the same loss on reload). A marker key the page never
// touches tells the browser's loss apart from the page wiping its own data: only when the marker is gone too is the storage
// put back and the link opened again. A page that wipes qa-bank keeps the marker, so FM63 still catches it.
const LINK_MARK = 'qib-link-mark';
async function openLink(page: Page, hash: string) {
  for (let i = 0; i < 3; i++) {
    const saved = await page.evaluate(k => {
      try { localStorage.setItem(k, '1'); return Object.fromEntries(Object.keys(localStorage).map(x => [x, localStorage.getItem(x)!])); } catch { return null; }
    }, LINK_MARK);
    await page.goto('about:blank');
    await load(page, PAGE_URL + hash);
    const kept = await page.evaluate(k => {
      try { const ok = localStorage.getItem(k) === '1'; localStorage.removeItem(k); return ok; } catch { return true; }
    }, LINK_MARK);
    if (kept || !saved) return;
    if (process.env.QIB_SEED_LOG) console.log(`openLink: storage lost on the hop through about:blank, retry ${i + 1}`);
    await page.evaluate(([e, k]) => { localStorage.clear(); for (const [x, y] of Object.entries(e)) if (x !== k) localStorage.setItem(x, y); }, [saved, LINK_MARK] as const);
  }
  throw new Error('openLink: the storage did not survive 3 hops through about:blank');
}
// Types a search, waits for the Share button and presses it; returns the text of the link field.
async function share(page: Page, query: string): Promise<string> {
  await gsearch(page).fill(query);
  await expect(shareBtn(page)).toBeVisible();
  await shareBtn(page).click();
  await expect(shareLink(page)).toBeVisible();
  return shareLink(page).inputValue();
}
// Makes the clipboard accept or refuse for every page load after this call (a later call overrides an earlier one).
async function stubClipboard(page: Page, ok: boolean) {
  await page.addInitScript(accept => {
    Object.defineProperty(Navigator.prototype, 'clipboard', {
      configurable: true,
      get: () => ({ writeText: () => (accept ? Promise.resolve() : Promise.reject(new DOMException('denied', 'NotAllowedError'))), readText: () => Promise.reject(new DOMException('denied', 'NotAllowedError')) }),
    });
    if (!accept) document.execCommand = () => false;
  }, ok);
}
const cardsOf2 = { u001: card('Is a PUT request idempotent?', 'Yes, repeating it gives the same result.', 'Acme Corp'), u002: card('Explain idempotent retries', 'A retry must not change the result.') };

// =====================================================================================================
// Sharing (FM55, FM57, FM58)
// =====================================================================================================
test.describe('Sharing', () => {

  test('FM55: a search shows Share these N beside Quiz these N; pressing it shows the link of the result ids', async ({ bank: page }) => {
    await gsearch(page).fill('idempotent');
    await expect(shareBtn(page)).toBeVisible();
    const ids = await bankIdsOfSearch(page);
    expect(ids.length, 'the search has between 3 and 100 matches').toBeGreaterThanOrEqual(3);
    expect(ids.length).toBeLessThanOrEqual(100);
    const expected = linkForm(ids);
    expect(expected, 'the scenario holds a run and single ids').toMatch(/q\d{4}-q\d{4},.*q\d{4}(,|$)/);
    await expect(page.locator('#gsearch-results #gsearch-share')).toHaveCount(1);
    await expect(page.locator('#gsearch-results #gsearch-quiz')).toHaveText(`Quiz these ${ids.length}`);
    await expect(shareBtn(page)).toHaveText(`Share these ${ids.length}`);
    await expect(page.locator('#gsearch-share-note')).toBeHidden();
    await expect(shareLink(page)).toHaveCount(0);
    await shareBtn(page).click();
    const link = page.getByRole('textbox', { name: 'Link to these questions', exact: true });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute('id', 'share-link');
    await expect(link).toHaveValue(SITE + '#set=' + expected);
    const sel = await link.evaluate((el: HTMLInputElement) => ({ start: el.selectionStart, end: el.selectionEnd, len: el.value.length, ro: el.readOnly }));
    expect(sel, 'read-only, all text selected').toEqual({ start: 0, end: sel.len, len: sel.len, ro: true });
    await expect(shareStatus(page)).toHaveAttribute('role', 'status');
    await expect(shareStatus(page)).toHaveText(STATUS);
  });

  test('FM55: typing in the search field redraws the results and the link field goes away', async ({ bank: page }) => {
    await share(page, 'idempotent');
    await gsearch(page).fill('idempotent ');
    await expect(shareLink(page)).toHaveCount(0);
    await gsearch(page).fill('idempotent');
    await expect(shareLink(page)).toHaveCount(0);
    await expect(shareBtn(page)).toBeVisible();
  });

  test('FM55: when the clipboard refuses, the status reads Copy the link above. and the link stays in the field', async ({ watched: page }) => {
    await stubClipboard(page, false);
    await load(page);
    const link = await share(page, 'idempotent');
    expect(link).toMatch(/^https:\/\/bartech-lab\.github\.io\/qa-interview-bank\/#set=q\d{4}/);
    await expect(shareStatus(page)).toHaveText('Copy the link above.');
  });

  test('FM55: when the clipboard accepts, the status reads Link copied.', async ({ watched: page }) => {
    await stubClipboard(page, true);
    await load(page);
    await share(page, 'idempotent');
    await expect(shareStatus(page)).toHaveText('Link copied.');
  });

  test('FM55: the link always starts with the hosted address, also from a page opened as a file', async ({ bank: page }) => {
    expect(page.url().startsWith('file:')).toBe(true);
    const link = await share(page, 'idempotent');
    expect(link.startsWith(SITE + '#set=')).toBe(true);
    expect(link).not.toContain('file:');
  });

  test('FM57: a search matching every bank question shares all of them, and the link lists them all in bank order on a fresh page', async ({ bank: page }) => {
    await gsearch(page).fill('tier:core tier:standard tier:niche');
    await expect(shareBtn(page)).toHaveText(`Share these ${ALL.length}`);
    await shareBtn(page).click();
    const link = await shareLink(page).inputValue();
    expect(link).toBe(SITE + '#set=' + linkForm(ALL));
    await openLink(page, link.slice(SITE.length));
    await expect(page.locator('#shared h1')).toHaveText('Shared questions');
    await expect(page.locator('#shared-count')).toHaveText(new RegExp(`^${String(ALL.length).replace(/(\d)(\d{3})$/, '$1,?$2')} questions$`));
    await expect(sharedRows(page)).toHaveCount(ALL.length);
    expect(await sharedIds(page)).toEqual(ALL);
    await expect(page.locator('#shared-missing')).toHaveCount(0);
    expect(hashOf(page)).toBe('#set=' + linkForm(ALL));
  });

  test('FM58: with 2 own cards among the matches, N counts bank questions only, the note says 2 left out, and no card is in the link', async ({ open }) => {
    const page = await open({ seed: seedWith({ cards: cardsOf2 }) });
    await gsearch(page).fill('idempotent');
    await expect(shareBtn(page)).toBeVisible();
    await expect(page.locator('#gsearch-results .rq-row[data-id="u001"]')).toHaveCount(1);
    await expect(page.locator('#gsearch-results .rq-row[data-id="u002"]')).toHaveCount(1);
    const ids = await bankIdsOfSearch(page);
    expect(ids.length).toBeGreaterThanOrEqual(3);
    await expect(shareBtn(page)).toHaveText(`Share these ${ids.length}`);
    await expect(page.locator('#gsearch-share-note')).toHaveText('Your own cards stay in this browser: 2 left out of the link.');
    await shareBtn(page).click();
    const link = await shareLink(page).inputValue();
    expect(link).toBe(SITE + '#set=' + linkForm(ids));
    expect(link).not.toMatch(/u00|Acme|idempotent/i);
  });

  test('FM58: is:card alone shows the note and no share button', async ({ open }) => {
    const page = await open({ seed: seedWith({ cards: cardsOf2 }) });
    await gsearch(page).fill('is:card');
    await expect(page.locator('#gsearch-results .rq-row')).toHaveCount(2);
    await expect(page.locator('#gsearch-share-note')).toHaveText('Your own cards stay in this browser: 2 left out of the link.');
    await expect(shareBtn(page)).toHaveCount(0);
    await expect(shareLink(page)).toHaveCount(0);
  });

  test('FM58: one own card reads 1 left out, in the same words', async ({ open }) => {
    const page = await open({ seed: seedWith({ cards: { u001: cardsOf2.u001 } }) });
    await gsearch(page).fill('is:card');
    await expect(page.locator('#gsearch-results .rq-row')).toHaveCount(1);
    await expect(page.locator('#gsearch-share-note')).toHaveText('Your own cards stay in this browser: 1 left out of the link.');
    await expect(shareBtn(page)).toHaveCount(0);
  });
});

// =====================================================================================================
// Opening a link (FM56, FM59 to FM62)
// =====================================================================================================
test.describe('Opening a link', () => {

  test('FM56: the address is rewritten to the link form, replaced and not pushed', async ({ bank: page }) => {
    expect(linkForm(['q0001', 'q0002', 'q0003', 'q0005', 'q0007', 'q0008'])).toBe('q0001-q0003,q0005,q0007-q0008');   // the test's own link form matches the spec
    expect(linkForm(['q0003', 'q0001', 'q0003'])).toBe('q0001,q0003');
    await openLink(page, '#set=q0001,q0002,q0003,q0005,q0007,q0008');
    await expect(page.locator('#shared')).toBeVisible();
    await expect.poll(() => hashOf(page)).toBe('#set=q0001-q0003,q0005,q0007-q0008');
    expect(await sharedIds(page)).toEqual(['q0001', 'q0002', 'q0003', 'q0005', 'q0007', 'q0008']);
    await page.goBack();
    expect(page.url(), 'Back leaves the page: the rewrite did not add a history entry').toBe('about:blank');
  });

  test('FM56: repeated ids count once and the link form is sorted', async ({ bank: page }) => {
    await openLink(page, '#set=q0003,q0001,q0003');
    await expect(page.locator('#shared')).toBeVisible();
    await expect.poll(() => hashOf(page)).toBe('#set=q0001,q0003');
    await expect(page.locator('#shared-count')).toHaveText('2 questions');
    expect(await sharedIds(page)).toEqual(['q0001', 'q0003']);
  });

  const SET = ['q0003', 'q0004', 'q0010', 'q0360', 'q0361', 'q0700', 'q1013'];
  test('FM59: a link opens #shared with the heading, the count and exactly the set in bank order, and the Learn tab is current', async ({ bank: page }) => {
    await openLink(page, '#set=' + SET.slice().reverse().join(','));   // the link lists the ids backwards; the rows follow the bank
    await expect(page.locator('#shared')).toBeVisible();
    await expect(page.locator('#shared h1')).toHaveText('Shared questions');
    await expect(page.locator('#shared-count')).toHaveText(`${SET.length} questions`);
    await expect(sharedRows(page)).toHaveCount(SET.length);
    expect(await sharedIds(page)).toEqual(SET);
    for (const id of SET) {
      const text = norm(await page.locator(`#shared .rq-row[data-id="${id}"]`).innerText());
      expect(text, id + ' title').toContain(plain(byId.get(id)!.title));
      expect(text.toLowerCase(), id + ' tier').toContain(byId.get(id)!.tier.toLowerCase());
    }
    await expect(page.getByRole('button', { name: 'Learn', exact: true })).toHaveClass(/\bon\b/);
    await expect(page.locator('#shared-quiz')).toHaveText(`Quiz these ${SET.length}`);
    await expect(page.locator('#shared-home')).toHaveText('All topics');
    await expect(page.locator('#shared-empty')).toHaveCount(0);
    await expect(page.locator('#shared-missing')).toHaveCount(0);
    await expect(page.locator('#learn')).toBeHidden();
    await expect(page.getByRole('button', { name: /Show answer/ })).toHaveCount(0);   // nothing started by itself
  });

  test('FM59: Quiz these N starts a round of exactly those questions', async ({ bank: page }) => {
    await openLink(page, '#set=' + linkForm(SET));
    await expect(page.locator('#shared')).toBeVisible();
    await quizThese(page).click();
    const asked = await playRound(page, 'shaky');
    expect(asked.length, 'one question each').toBe(SET.length);
    expect(asked.slice().sort()).toEqual(SET);
  });

  test('FM59: a row opens that question in Learn with #qNNNN in the address', async ({ bank: page }) => {
    await openLink(page, '#set=' + linkForm(SET));
    await page.locator('#shared .rq-row[data-id="q0361"]').click();
    await expect(page.locator('#learn')).toBeVisible();
    expect(await currentId(page)).toBe('q0361');
    expect(hashOf(page)).toBe('#q0361');
    await expect(page.locator('#shared')).toBeHidden();
  });

  test('FM55 and FM59: the link made from a search opens the same rows, with the same text as the search rows', async ({ bank: page }) => {
    const link = await share(page, 'idempotent');
    const ids = await bankIdsOfSearch(page);
    const inSearch: Record<string, string> = {};
    for (const id of ids) inSearch[id] = norm(await page.locator(`#gsearch-results .rq-row[data-id="${id}"]`).innerText());
    await openLink(page, link.slice(SITE.length));
    await expect(page.locator('#shared')).toBeVisible();
    expect(await sharedIds(page)).toEqual(ids);
    await expect(page.locator('#shared-count')).toHaveText(`${ids.length} questions`);
    for (const id of ids) expect(norm(await page.locator(`#shared .rq-row[data-id="${id}"]`).innerText()), id).toBe(inSearch[id]);
  });

  // FM115 (docs/phase10-spec.md): the link v0.6.0 made for a search keeps opening the same list, in the same order.
  test('FM115: the #set= link made by v0.6.0 opens #shared with exactly the rows v0.6.0 listed, in order', async ({ bank: page }) => {
    const rel: { query: string; link: string; ids: string[] } = JSON.parse(fs.readFileSync('tests/fixtures/stable/set-v0.6.0.json', 'utf8'));
    expect(rel.ids.length, 'control: the released list is long and holds ranges').toBeGreaterThan(50);
    expect(rel.link).toContain('#set=');
    await openLink(page, rel.link.slice(rel.link.indexOf('#')));
    await expect(page.locator('#shared')).toBeVisible();
    expect(await sharedIds(page), `link of the search "${rel.query}" made by v0.6.0`).toEqual(rel.ids);
    await expect(page.locator('#shared-count')).toHaveText(new RegExp(`^${rel.ids.length} questions$`));
    await expect(page.locator('#shared-missing')).toHaveCount(0);
  });

  test('FM60: unknown, ignored and repeated parts: known ids listed, one missing id in the singular, address rewritten', async ({ bank: page }) => {
    await openLink(page, '#set=q0001,q9999,abc,q0010-q0005,q0003');
    await expect(page.locator('#shared')).toBeVisible();
    expect(await sharedIds(page)).toEqual(['q0001', 'q0003']);
    await expect(page.locator('#shared-count')).toHaveText('2 questions');
    await expect(page.locator('#shared-missing')).toHaveText('1 question in the link is not in this version of the bank.');
    await expect.poll(() => hashOf(page)).toBe('#set=q0001,q0003,q9999');
    await expect(quizThese(page)).toHaveText('Quiz these 2');
  });

  test('FM60: several missing ids read in the plural and a missing run keeps its link form', async ({ bank: page }) => {
    await openLink(page, '#set=q0001,q9998,q9999');
    await expect(page.locator('#shared-missing')).toHaveText('2 questions in the link are not in this version of the bank.');
    await expect(page.locator('#shared-count')).toHaveText('1 question');
    await expect.poll(() => hashOf(page)).toBe('#set=q0001,q9998-q9999');
  });

  for (const hash of ['#set=q9990-q9999', '#set=', '#set=abc,q0010-q0005']) {
    test(`FM60: ${hash} shows the empty text and no rows, no count and no quiz button`, async ({ bank: page }) => {
      await openLink(page, hash);
      await expect(page.locator('#shared-empty')).toHaveText('This link holds no questions this page knows.');
      await expect(sharedRows(page)).toHaveCount(0);
      await expect(page.locator('#shared-count')).toHaveCount(0);
      await expect(page.locator('#shared-quiz')).toHaveCount(0);
      await expect(quizThese(page)).toHaveCount(0);
      await expect(page.locator('#shared-home')).toHaveText('All topics');
    });
  }

  test('FM61: %2C between ids works like a comma', async ({ bank: page }) => {
    await openLink(page, '#set=q0001%2Cq0002%2Cq0005');
    await expect(page.locator('#shared')).toBeVisible();
    expect(await sharedIds(page)).toEqual(['q0001', 'q0002', 'q0005']);
    await expect(page.locator('#shared-missing')).toHaveCount(0);
    await expect.poll(() => hashOf(page)).toBe('#set=q0001-q0002,q0005');
  });

  test('FM61: %2C and a comma can be mixed, with a range', async ({ bank: page }) => {
    await openLink(page, '#set=q0010-q0012%2Cq0020,q0030%2Cq9999');
    await expect(page.locator('#shared')).toBeVisible();
    expect(await sharedIds(page)).toEqual(['q0010', 'q0011', 'q0012', 'q0020', 'q0030']);
    await expect(page.locator('#shared-missing')).toHaveText('1 question in the link is not in this version of the bank.');
  });

  test('FM62: a reload keeps the list', async ({ bank: page }) => {
    await openLink(page, '#set=q0003,q0001,q9999,q0008,q0007');
    await expect(page.locator('#shared')).toBeVisible();
    await expect.poll(() => hashOf(page)).toBe('#set=q0001,q0003,q0007-q0008,q9999');
    await reload(page);
    await expect(page.locator('#shared')).toBeVisible();
    expect(await sharedIds(page)).toEqual(['q0001', 'q0003', 'q0007', 'q0008']);
    await expect(page.locator('#shared-missing')).toHaveText('1 question in the link is not in this version of the bank.');
    expect(hashOf(page)).toBe('#set=q0001,q0003,q0007-q0008,q9999');
  });

  test('FM62: #shared-home goes home and clears the address', async ({ bank: page }) => {
    await openLink(page, '#set=q0001-q0003');
    await page.getByRole('button', { name: 'All topics', exact: true }).click();
    await expect(page.locator('#shared')).toBeHidden();
    await expect(gsearch(page)).toBeVisible();
    expect(new URL(page.url()).hash).toBe('');
  });

  test('FM62: the logo goes home and clears the address', async ({ bank: page }) => {
    await openLink(page, '#set=q0001-q0003');
    await expect(page.locator('#shared')).toBeVisible();
    await page.getByRole('button', { name: 'QA Interview Bank', exact: true }).click();
    await expect(page.locator('#shared')).toBeHidden();
    await expect(gsearch(page)).toBeVisible();
    expect(new URL(page.url()).hash).toBe('');
  });

  test('FM62: a header tab leaves the list and clears the address', async ({ bank: page }) => {
    await openLink(page, '#set=q0001-q0003');
    await expect(page.locator('#shared')).toBeVisible();
    await page.locator('#tab-quiz').click();
    await expect(page.locator('#shared')).toBeHidden();
    expect(new URL(page.url()).hash).toBe('');
  });

  test('FM62: changing the address from #q0001 to #set=… on an open page opens the list; another set replaces it', async ({ bank: page }) => {
    await openLink(page, '#q0001');
    await expect(page.locator('#learn')).toBeVisible();
    expect(await currentId(page)).toBe('q0001');
    await page.evaluate(() => { location.hash = '#set=q0002,q0003,q0009'; });
    await expect(page.locator('#shared')).toBeVisible();
    expect(await sharedIds(page)).toEqual(['q0002', 'q0003', 'q0009']);
    await expect(page.getByRole('button', { name: 'Learn', exact: true })).toHaveClass(/\bon\b/);
    await expect.poll(() => hashOf(page)).toBe('#set=q0002-q0003,q0009');
    await page.evaluate(() => { location.hash = '#set=q0005'; });
    await expect(page.locator('#shared-count')).toHaveText('1 question');
    expect(await sharedIds(page)).toEqual(['q0005']);
  });
});

// =====================================================================================================
// Storage (FM63)
// =====================================================================================================
test.describe('Storage', () => {

  test('FM63: sharing, opening a link and starting its quiz leave storage byte-identical', async ({ open }) => {
    const page = await open({ seed: seedWith({ known: marks(['q0001', 'q0002']), notes: { q0003: 'a note' }, cards: cardsOf2 }) });
    const before = await snapshot(page);
    expect(before).toContain('a note');
    const link = await share(page, 'idempotent');
    expect(await snapshot(page), 'after sharing').toBe(before);
    await openLink(page, link.slice(SITE.length));
    await expect(page.locator('#shared')).toBeVisible();
    expect(await snapshot(page), 'after opening the link').toBe(before);
    await quizThese(page).click();
    await expect(page.getByRole('button', { name: /Show answer/ })).toBeVisible();
    expect(await snapshot(page), 'after starting the quiz').toBe(before);
  });

  test('FM63: with storage blocked a link opens with no page error', async ({ open }) => {
    const page = await open({ blockRead: true });
    await openLink(page, '#set=q0001-q0003,q9999');
    await expect(page.locator('#shared')).toBeVisible();
    expect(await sharedIds(page)).toEqual(['q0001', 'q0002', 'q0003']);
    await expect(page.locator('#shared-missing')).toBeVisible();
    await quizThese(page).click();
    await expect(page.getByRole('button', { name: /Show answer/ })).toBeVisible();
  });

  test('FM63: with storage blocked sharing works too', async ({ open }) => {
    const page = await open({ blockRead: true });
    const link = await share(page, 'idempotent');
    expect(link).toMatch(/^https:\/\/bartech-lab\.github\.io\/qa-interview-bank\/#set=q\d{4}/);
  });

  test('FM63: with every write refused a link still opens and its quiz starts', async ({ open }) => {
    const page = await open({ fullStorage: true });
    await openLink(page, '#set=q0001-q0003');
    await page.evaluate(() => { (window as unknown as { __full: boolean }).__full = true; });
    await expect(page.locator('#shared')).toBeVisible();
    await quizThese(page).click();
    await expect(page.getByRole('button', { name: /Show answer/ })).toBeVisible();
  });
});

// =====================================================================================================
// Screen and contrast (FM71, FM72)
// =====================================================================================================
test.describe('Screen and contrast', () => {

  test('FM71: on a 390 px screen #shared with 50 rows and a missing line causes no sideways scroll @narrow', { tag: '@narrow' }, async ({ bank: page, fitsScreen }) => {
    const ids = ALL.filter((_, i) => i % 21 === 0).slice(0, 50);
    expect(ids.length).toBe(50);
    await openLink(page, '#set=' + linkForm([...ids, 'q9999']));
    await expect(sharedRows(page)).toHaveCount(50);
    await expect(page.locator('#shared-missing')).toBeVisible();
    await fitsScreen();
    await page.locator('#shared-quiz').scrollIntoViewIfNeeded();
    await expect(page.locator('#shared-quiz')).toBeVisible();
    await fitsScreen();
  });

  test('FM71: on a 390 px screen the search results with the note, the link field and its status cause no sideways scroll @narrow', { tag: '@narrow' }, async ({ open, fitsScreen }) => {
    const page = await open({ seed: seedWith({ cards: cardsOf2 }) });
    await share(page, 'idempotent');
    await expect(page.locator('#gsearch-share-note')).toBeVisible();
    await expect(shareStatus(page)).toBeVisible();
    await fitsScreen();
    await share(page, 'tier:core tier:standard tier:niche');   // the longest link
    await expect(shareLink(page)).toBeVisible();
    await fitsScreen();
  });

  for (const theme of THEMES) {
    test(`FM72: #share-status (both texts), #shared-count and #shared-missing reach 4.5:1 in the ${theme} theme`, async ({ open }) => {
      const page = await open({ seed: { ...seedWith({}), 'qa-bank-theme': theme } });
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      for (const [ok, text] of [[true, 'Link copied.'], [false, 'Copy the link above.']] as const) {
        await stubClipboard(page, ok);
        await reload(page);
        await share(page, 'idempotent');
        await expect(shareStatus(page)).toHaveText(text);
        const c = await lowestContrast(page, '#share-status');
        expect(c.checked, `#share-status "${text}"`).toBeGreaterThan(0);
        expect(c.lowest, `#share-status "${text}" in ${theme}`).toBeGreaterThanOrEqual(4.5);
      }
      await openLink(page, '#set=q0001-q0003,q9999');
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      await expect(page.locator('#shared-missing')).toBeVisible();
      for (const sel of ['#shared-count', '#shared-missing']) {
        const c = await lowestContrast(page, sel);
        expect(c.checked, sel).toBeGreaterThan(0);
        expect(c.lowest, `${sel} in ${theme}`).toBeGreaterThanOrEqual(4.5);
      }
    });
  }
});
