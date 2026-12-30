import { test, expect, load, reload, bankData, goTo } from './fixtures';
import { openById, blocks, isTs, isRunTs, isTask } from './code-helpers';
import { card, seedWith } from './phase6-helpers';

const saved = (page: import('@playwright/test').Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('qa-bank') || '{"known":{},"code":{}}'));

test('home lists the 12 topics and no reset button before any progress', async ({ bank, fitsScreen }) => {
  await expect(bank.locator('.topic')).toHaveCount(12);
  await expect(bank.getByRole('button', { name: 'Reset my progress', exact: true })).toHaveCount(0);
  await fitsScreen();
});

test('marking a question as known counts it and saves it under the question id', async ({ bank, fitsScreen }) => {
  await bank.locator('.topic').first().click();
  await bank.locator('.known-btn').click();
  await expect(bank.locator('#ov-text')).toHaveText(/^1 \//);
  const s = await saved(bank);
  expect(Object.keys(s.known)).toEqual(['q0001']);
  await fitsScreen();
});

test('progress saved by the old version (file and question text) is kept and moved to the id', async ({ page }) => {
  await load(page);
  const d = await bankData(page);
  const first = { key: d[0].file + '|' + d[0].q, id: d[0].id };
  await page.evaluate(k => localStorage.setItem('qa-bank', JSON.stringify({ known: { [k]: 1 }, code: { [k]: '// old edit' } })), first.key);
  await reload(page);
  await expect(page.locator('#ov-text')).toHaveText(/^1 \//);
  await page.locator('.topic').first().click();
  await page.locator('.known-btn').click();
  await page.locator('.known-btn').click();
  const s = await saved(page);
  expect(s.known).toEqual({ [first.id]: 1 });
  expect(s.code).toEqual({ [first.id]: '// old edit' });
});

test('the live-coding editor saves an edit', async ({ bank, fitsScreen }) => {
  await bank.evaluate(() => (window as unknown as { go: (v: string, a: string) => void }).go('learn', '13-live-coding'));
  for (let i = 0; i < 60 && !(await bank.locator('.editor').count()); i++) await bank.getByRole('button', { name: 'Next →', exact: true }).click();
  // The editor's editable part is named "Code editor": a text box first, CodeMirror once unpacked (docs/phase3-spec.md).
  await expect(bank.locator('.editor .cm-editor')).toBeVisible();
  await bank.getByRole('textbox', { name: 'Code editor', exact: true }).first().fill('// my edit');
  await expect.poll(async () => Object.keys((await saved(bank)).code).length).toBe(1);
  await fitsScreen();
});

test('a one-question quiz can be revealed and rated', async ({ bank, fitsScreen }) => {
  await bank.locator('#tab-quiz').click();
  await fitsScreen();
  await bank.locator('.startrow .btn.primary').click();
  await bank.getByRole('button', { name: /Show answer/ }).click();
  await fitsScreen();
  await bank.getByRole('button', { name: /Knew it/ }).click();
  await expect(bank.locator('#ov-text')).toHaveText(/^1 \//);
});

test('reset asks in the page, Cancel keeps progress, Yes clears it for good', async ({ bank }) => {
  await bank.locator('.topic').first().click();
  await bank.locator('.known-btn').click();
  await bank.getByRole('button', { name: 'Learn', exact: true }).click();
  await bank.getByRole('button', { name: 'Reset my progress', exact: true }).click();
  await expect(bank.locator('#reset-ask')).toHaveText(/1 known mark\?/);
  await bank.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(bank.locator('#ov-text')).toHaveText(/^1 \//);
  await bank.getByRole('button', { name: 'Reset my progress', exact: true }).click();
  await bank.getByRole('button', { name: 'Yes, reset', exact: true }).click();
  await expect(bank.locator('#ov-text')).toHaveText(/^0 \//);
  await reload(bank);
  await expect(bank.locator('#ov-text')).toHaveText(/^0 \//);
  const s = await saved(bank);  // opening the page saves today's daily mix, so check the progress parts only
  expect(s.known).toEqual({});
  expect(s.code).toEqual({});
});

test('each answer links a prefilled issue that names the question id', async ({ bank }) => {
  await bank.locator('.topic').first().click();
  const link = bank.getByRole('link', { name: 'Report a problem with this answer', exact: true });
  const href = new URL((await link.getAttribute('href'))!);
  expect(href.origin + href.pathname).toBe('https://github.com/bartech-lab/qa-interview-bank/issues/new');
  expect(href.searchParams.get('title')).toMatch(/^\[q0001\] /);
  expect(href.searchParams.get('body')).toContain('Id: q0001');
});

test('the page text claims nothing about real interviews and carries no Polish answer blocks', async ({ bank }) => {
  const html = await bank.content();
  expect(html).not.toMatch(/asked in (a )?real interviews?/i);
  expect(html).not.toContain('Powiedz:');
});

// ---------------------------------------------------------------- Phase 11 (docs/phase11-spec.md, sections 3 and 5). Written from the spec only.
type Verified = { date: string; tools: { name: string; version: string }[] } | null;
type Pg = import('@playwright/test').Page;
// Plants the parsed Verified field on a question of the page's global Q and the tool table the page compares against.
const plant = (page: Pg, id: string, v: Verified, table?: Record<string, string>) => page.evaluate(([i, vv, t]) => {
  (0, eval)('Q').find((x: { id: string }) => x.id === i).verified = vv;
  if (t) Object.assign((0, eval)('TOOL_VERSIONS'), t);
}, [id, v, table] as const);
// Opens the question from another view so the answer is drawn again, with the clock as it is now.
async function redraw(page: Pg, id: string) { await goTo(page, 'learn', '01-playwright'); await openById(page, id); }
const marks = (page: Pg) => page.locator('.verified-stale').allTextContents().then(t => t.map(x => x.replace(/\s+/g, ' ').trim()));
const DATE_STALE = 'May be out of date: verified more than 12 months ago.';
const behind = (name: string, was: string, now: string) => `May be out of date: checked with ${name} ${was}; the bank now checks against ${now}.`;
const LA_NOON = (d: string) => new Date(`${d}T12:00:00-08:00`);  // Los Angeles is UTC-8 on every date used here (November to March)
const TABLE = { Playwright: '1.65', TypeScript: '7.0', Node: '26', SQLite: '3.54' };
const NO_TOOLS = (date: string): Verified => ({ date, tools: [] });
// The 12-month rule applies only to a line that names a tool; TypeScript 7.0.2 matches the table, so only the date can make it stale.
const TS_NOW = (date: string): Verified => ({ date, tools: [{ name: 'TypeScript', version: '7.0.2' }] });

test.describe('Phase 11: the Verified line and the stale mark (FM121)', () => {
  test.use({ timezoneId: 'America/Los_Angeles' });
  // a plain (no Starter) question of 13-live-coding.md
  const live = async (page: Pg) => (await bankData(page)).find(q => q.file === '13-live-coding' && !isTask(q))!.id;

  test('FM121.1 the answer shows .verified with the date as written and its tools, after the Sources line', async ({ open }) => {
    const page = await open({ time: LA_NOON('2026-12-01') });
    const id = await live(page);
    await plant(page, id, { date: '2026-11-30', tools: [{ name: 'Playwright', version: '1.65.1' }, { name: 'TypeScript', version: '7.0.2' }] }, TABLE);
    await redraw(page, id);
    await expect(page.locator('.verified')).toHaveCount(1);
    await expect(page.locator('.verified')).toHaveText('Verified 2026-11-30 with Playwright 1.65.1 and TypeScript 7.0.2');
    await expect(page.locator('.verified-stale')).toHaveCount(0);
    await plant(page, id, { date: '2026-11-30', tools: [{ name: 'Playwright', version: '1.65.1' }, { name: 'TypeScript', version: '7.0.2' }, { name: 'Node', version: '26.1' }] });
    await redraw(page, id);
    await expect(page.locator('.verified')).toHaveText('Verified 2026-11-30 with Playwright 1.65.1, TypeScript 7.0.2 and Node 26.1');
    await plant(page, id, NO_TOOLS('2026-11-30'));
    await redraw(page, id);
    await expect(page.locator('.verified')).toHaveText('Verified 2026-11-30');
    await plant(page, id, { date: '2026-11-30', tools: [{ name: 'Node', version: '26' }] });
    await redraw(page, id);
    await expect(page.locator('.verified')).toHaveText('Verified 2026-11-30 with Node 26');
  });

  test('FM121.1 the .verified line sits under the Sources line of a question that has one', async ({ open }) => {
    const page = await open({ time: LA_NOON('2026-12-01') });
    const withSource = (await bankData(page)).find(q => q.file === '01-playwright' && !isTask(q) && /\*\*Source:\*\* https?:/.test(q.body))!.id;
    await plant(page, withSource, NO_TOOLS('2026-11-30'), TABLE);
    await redraw(page, withSource);
    await expect(page.locator('.sources')).toHaveCount(1);
    await expect(page.locator('.verified')).toHaveCount(1);
    const after = await page.evaluate(() => !!(document.querySelector('.sources')!.compareDocumentPosition(document.querySelector('.verified')!) & Node.DOCUMENT_POSITION_FOLLOWING));
    expect(after, '.verified comes after .sources in the page').toBe(true);
  });

  // The date is 2026-11-30; the clock is local Los Angeles time. The anniversary is 2027-11-30.
  for (const [now, stale, why] of [
    ['2027-11-29', false, 'one day before the anniversary'],
    ['2027-11-30', false, 'the anniversary itself'],
    ['2027-12-01', true, 'one day after the anniversary'],
    ['2026-12-01', false, 'a day after verifying'],
  ] as const) {
    test(`FM121.2 clock ${now} 12:00 local: ${stale ? 'stale' : 'not stale'} (${why})`, async ({ open }) => {
      const page = await open({ time: LA_NOON(now) });
      const id = await live(page);
      await plant(page, id, TS_NOW('2026-11-30'), TABLE);
      await redraw(page, id);
      await expect(page.locator('.verified')).toHaveText('Verified 2026-11-30 with TypeScript 7.0.2');
      if (stale) expect(await marks(page)).toEqual([DATE_STALE]);
      else await expect(page.locator('.verified-stale')).toHaveCount(0);
    });
  }

  test('FM121.2 the stale mark follows the reader\'s local date, also late in the evening when UTC is already the next day', async ({ open }) => {
    const page = await open({ time: new Date('2027-11-30T17:00:00-08:00') });  // 2027-12-01 01:00 UTC
    const id = await live(page);
    await plant(page, id, TS_NOW('2026-11-30'), TABLE);
    await redraw(page, id);
    await expect(page.locator('.verified-stale')).toHaveCount(0);
    await page.clock.setFixedTime(new Date('2027-12-01T00:30:00-08:00'));
    await redraw(page, id);
    expect(await marks(page)).toEqual([DATE_STALE]);
  });

  test('FM121.2 29 February plus 12 months is 1 March: not stale on 1 March, stale on 2 March', async ({ open }) => {
    const page = await open({ time: LA_NOON('2025-02-28') });
    const id = await live(page);
    for (const [now, stale] of [['2025-02-28', false], ['2025-03-01', false], ['2025-03-02', true]] as const) {
      await page.clock.setFixedTime(LA_NOON(now));
      await plant(page, id, TS_NOW('2024-02-29'), TABLE);
      await redraw(page, id);
      await expect(page.locator('.verified')).toHaveText('Verified 2024-02-29 with TypeScript 7.0.2');
      if (stale) expect(await marks(page), now).toEqual([DATE_STALE]);
      else await expect(page.locator('.verified-stale'), now).toHaveCount(0);
    }
  });

  test('FM121.2 a line without a tool is never stale by its date: test design and soft skills do not age', async ({ open }) => {
    const page = await open({ time: LA_NOON('2027-12-01') });
    const id = await live(page);
    for (const now of ['2027-12-01', '2031-06-15']) {
      await page.clock.setFixedTime(LA_NOON(now));
      await plant(page, id, NO_TOOLS('2026-11-30'), TABLE);
      await redraw(page, id);
      await expect(page.locator('.verified'), now).toHaveText('Verified 2026-11-30');
      await expect(page.locator('.verified-stale'), now).toHaveCount(0);
      // control: the same date with a tool is stale on that day
      await plant(page, id, TS_NOW('2026-11-30'), TABLE);
      await redraw(page, id);
      expect(await marks(page), now).toEqual([DATE_STALE]);
    }
  });

  test('FM121.3 a tool checked with a lower minor than the table is stale and names both versions', async ({ open }) => {
    const page = await open({ time: LA_NOON('2026-12-01') });
    const id = await live(page);
    await plant(page, id, { date: '2026-11-30', tools: [{ name: 'Playwright', version: '1.65.1' }] }, { ...TABLE, Playwright: '1.100' });
    await redraw(page, id);
    expect(await marks(page)).toEqual([behind('Playwright', '1.65.1', '1.100')]);
    // a version compared as text would call 1.9 higher than 1.10
    await plant(page, id, { date: '2026-11-30', tools: [{ name: 'Playwright', version: '1.9.5' }] }, { ...TABLE, Playwright: '1.10' });
    await redraw(page, id);
    expect(await marks(page)).toEqual([behind('Playwright', '1.9.5', '1.10')]);
    // the precision is the table entry's: Node 26 compares the major only
    await plant(page, id, { date: '2026-11-30', tools: [{ name: 'Node', version: '25.9' }] }, TABLE);
    await redraw(page, id);
    expect(await marks(page)).toEqual([behind('Node', '25.9', '26')]);
  });

  test('FM121.3 equal at the precision of the entry, a higher version and a tool the table does not know are not stale', async ({ open }) => {
    const page = await open({ time: LA_NOON('2026-12-01') });
    const id = await live(page);
    for (const tools of [
      [{ name: 'Playwright', version: '1.65.1' }, { name: 'TypeScript', version: '7.0.2' }, { name: 'Node', version: '26.13.1' }, { name: 'SQLite', version: '3.54.0' }],
      [{ name: 'Playwright', version: '1.66.0' }, { name: 'Node', version: '27' }],
      [{ name: 'Cypress', version: '1.0' }],
    ]) {
      await plant(page, id, { date: '2026-11-30', tools }, TABLE);
      await redraw(page, id);
      await expect(page.locator('.verified')).toHaveCount(1);
      await expect(page.locator('.verified-stale'), JSON.stringify(tools)).toHaveCount(0);
    }
  });

  test('FM121.3 two tools behind give one sentence each, and the date reason comes first when both apply', async ({ open }) => {
    const page = await open({ time: LA_NOON('2027-12-01') });
    const id = await live(page);
    await plant(page, id, { date: '2026-11-30', tools: [{ name: 'Playwright', version: '1.64.1' }, { name: 'TypeScript', version: '6.9.1' }, { name: 'Node', version: '26.2' }] }, TABLE);
    await redraw(page, id);
    const text = (await marks(page)).join(' ');
    expect(text).toContain(DATE_STALE);
    expect(text).toContain(behind('Playwright', '1.64.1', '1.65'));
    expect(text).toContain(behind('TypeScript', '6.9.1', '7.0'));
    expect(text).not.toContain('Node');
    expect(text.indexOf(DATE_STALE), 'the date comes first').toBeLessThan(text.indexOf('checked with Playwright'));
    const first = await page.locator('.verified + .verified-stale').count();
    expect(first, 'the mark comes right after the .verified line').toBeGreaterThan(0);
  });

  test('FM121.3 a question without the line shows neither .verified nor a stale mark', async ({ open }) => {
    const page = await open({ time: LA_NOON('2030-01-01') });
    const id = await live(page);
    await plant(page, id, null, TABLE);
    await redraw(page, id);
    await expect(page.locator('#learn')).toContainText('Say');  // the answer is drawn
    await expect(page.locator('.verified')).toHaveCount(0);
    await expect(page.locator('.verified-stale')).toHaveCount(0);
  });

  test('FM121.4 own cards show neither, where the same field on a bank question shows both', async ({ open }) => {
    const page = await open({ time: LA_NOON('2030-01-01'), seed: seedWith({ cards: { u0aaa: card('My own question?', 'My own answer', 'Acme') } }) });
    const old: Verified = { date: '2020-01-01', tools: [{ name: 'Playwright', version: '0.1' }] };
    const id = await live(page);
    await plant(page, id, old, TABLE);
    await redraw(page, id);
    await expect(page.locator('.verified')).toHaveCount(1);
    await expect(page.locator('.verified-stale')).not.toHaveCount(0);
    const own = await page.evaluate(() => ((0, eval)('Q') as { own?: boolean; id: string }[]).find(x => x.own)!.id);
    await plant(page, own, old);
    await goTo(page, 'learn', 'my-cards');
    await expect(page.locator('#learn')).toContainText('My own question?');
    await expect(page.locator('.verified')).toHaveCount(0);
    await expect(page.locator('.verified-stale')).toHaveCount(0);
  });
});

// ---------------------------------------------------------------- FM123 TypeScript Playground link (idea 46)
const PLAY = 'https://www.typescriptlang.org/play/#src=';
const playLinks = (page: Pg) => page.locator('a.play-link').evaluateAll(as => as.map(a => {
  const pres = Array.from(document.querySelectorAll('pre')).filter(p => p.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING);  // the nearest block above the link
  const pre = pres[pres.length - 1];
  return {
    href: a.getAttribute('href') || '', target: a.getAttribute('target'), rel: a.getAttribute('rel'), text: (a.textContent || '').trim(),
    code: pre.querySelector('code')!.textContent || '', run: !!a.closest('.runblock'), inEditor: !!a.closest('.editor'),
  };
}));
// The ts blocks of a question that its answer draws: every ts block except a task's Starter.
const answerTs = (q: import('./fixtures').Q) => {
  const bs = blocks(q.body), si = isTask(q) ? bs.findIndex(b => !b.full) : -1;
  return bs.filter((b, i) => isTs(b) && i !== si);
};
const plain = (q: import('./fixtures').Q) => !isTask(q) && !/What does this print\?/.test(q.q) && /^q\d{4}$/.test(q.id);

test('FM123.1 every ts block of a question has the link, with decodeURIComponent of its URL equal to the text of its block', async ({ bank }) => {
  const q = (await bankData(bank)).find(x => plain(x) && answerTs(x).length >= 3)!;
  await openById(bank, q.id);
  await expect(bank.locator('a.play-link')).toHaveCount(answerTs(q).length);
  const links = await playLinks(bank);
  expect(links.length).toBeGreaterThanOrEqual(3);
  for (const l of links) {
    expect(l.href.startsWith(PLAY), l.href).toBe(true);
    expect(decodeURIComponent(l.href.slice(PLAY.length))).toBe(l.code);
    expect(l.text).toBe('Open in TypeScript Playground');
    expect(l.target).toBe('_blank');
    expect(l.rel).toBe('noopener');
  }
  expect(links.map(l => l.code), 'one link per ts block, in order').toEqual(answerTs(q).map(b => b.code));
});

for (const [name, re] of [['#', /#/], ['&', /&/], ['%', /%/], ['a double quote', /"/], ['a newline', /\n/], ['a plus sign and a less-than sign', /\+[\s\S]*</]] as const) {
  test(`FM123.2 a block with ${name} round-trips through the link`, async ({ bank }) => {
    const q = (await bankData(bank)).find(x => plain(x) && answerTs(x).some(b => re.test(b.code)))!;
    expect(q, `a question with a ts block holding ${name}`).toBeTruthy();
    await openById(bank, q.id);
    await expect(bank.locator('a.play-link')).toHaveCount(answerTs(q).length);
    const links = await playLinks(bank);
    const hit = links.filter(l => re.test(l.code));
    expect(hit.length).toBeGreaterThan(0);
    for (const l of links) {
      const payload = l.href.slice(PLAY.length);
      expect(decodeURIComponent(payload)).toBe(l.code);
      expect(payload, 'an encoded payload holds no raw # or & or space').not.toMatch(/[#& ]/);
    }
    for (const l of hit) {
      if (name === 'a newline') expect(l.href).toContain('%0A');
      expect(l.href.split('#').length, 'only the one # of #src=').toBe(2);
    }
  });
}

test('FM123.1 the link sits beside Run on a block that runs and in a bar of its own on one that does not', async ({ bank }) => {
  const q = (await bankData(bank)).find(x => plain(x) && answerTs(x).some(isRunTs) && answerTs(x).some(b => !isRunTs(b)))!;
  expect(q, 'a question with a ts block that runs and one that does not').toBeTruthy();
  await openById(bank, q.id);
  await expect(bank.locator('a.play-link')).toHaveCount(answerTs(q).length);
  const links = await playLinks(bank);
  expect(links.filter(l => l.run).length, 'links beside Run').toBe(answerTs(q).filter(isRunTs).length);
  expect(links.filter(l => !l.run).length, 'links in their own bar').toBe(answerTs(q).filter(b => !isRunTs(b)).length);
  await expect(bank.locator('.runblock .edbar a.play-link')).toHaveCount(answerTs(q).filter(isRunTs).length);
  await expect(bank.locator('.runblock .edbar button.run-block')).toHaveCount(answerTs(q).filter(isRunTs).length);
});

test('FM123.3 a SQL task has no link, and a TypeScript task has links on its answer blocks but none on its Starter editor', async ({ bank }) => {
  const all = await bankData(bank);
  const sql = all.find(q => q.id === 'q1030')!;
  await openById(bank, sql.id);
  await expect(bank.locator('.editor')).toHaveCount(1);
  await expect(bank.locator('a.play-link'), 'SQL blocks and a SQL Starter get no link').toHaveCount(0);
  const ts = all.find(q => q.id === 'q1019')!;
  expect(answerTs(ts).length).toBeGreaterThan(0);
  await openById(bank, ts.id);
  await expect(bank.locator('.editor')).toHaveCount(1);
  await expect(bank.locator('a.play-link')).toHaveCount(answerTs(ts).length);
  await expect(bank.locator('.editor a.play-link'), 'the Starter is the learner\'s own text').toHaveCount(0);
  const links = await playLinks(bank);
  expect(links.map(l => l.code)).toEqual(answerTs(ts).map(b => b.code));
  expect(links.some(l => l.inEditor)).toBe(false);
});

test('FM123.3 a question that mixes ts and sql blocks links only the ts ones', async ({ bank }) => {
  const q = (await bankData(bank)).find(x => x.id === 'q0456')!;  // the one question with both ts and sql blocks
  await openById(bank, q.id);
  const sqlBlocks = blocks(q.body).filter(b => /^sql(\s|$)/.test(b.info));
  expect(sqlBlocks.length, 'control: the question holds a SQL answer block').toBeGreaterThan(0);
  await expect(bank.locator('a.play-link')).toHaveCount(answerTs(q).length);
  for (const l of await playLinks(bank)) expect(sqlBlocks.map(b => b.code)).not.toContain(l.code);
});
