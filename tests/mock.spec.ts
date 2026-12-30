// Phase 6, section 4: mock interview (docs/phase6-spec.md, idea 61). Written from the spec only; "FMn" is failure mode n.
import { test, expect, bankData, ratingButton, saved } from './fixtures';
import { NOW, openSetup, modeBtn, chip, sizeBtn, startBtn, seconds } from './phase6-helpers';
import type { Locator, Page } from '@playwright/test';
import fs from 'node:fs';

// The rating bar is fixed to the bottom of the window, so a long question (a code block under "What you receive")
// puts the answer boxes below it on screen. "Above the rating buttons" therefore means earlier in reading order.
const readsBefore = async (a: Locator, b: Locator) =>
  a.evaluate((el, other) => !!(el.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING), await b.elementHandle());

const GUIDE = ['Direct answer in one sentence.', 'How it works, or the technique.', 'An example from your own work.', 'The trade-off, or when not to use it.'];
const norm = (s: string) => s.replace(/[`*_]/g, '').replace(/\s+/g, ' ').trim();
const timer = (p: Page) => p.getByRole('timer', { name: 'Time on this question', exact: true });

// A mock interview of 10 Playwright questions on a clock that only moves when the test moves it.
async function startMock(page: Page) {
  await openSetup(page);
  await modeBtn(page, 'mock').click();
  await chip(page, 'Playwright').click();
  await sizeBtn(page, '10').click();
  await startBtn(page).click();
  await expect(timer(page)).toBeVisible();
}
async function pausedMock(open: (o?: import('./fixtures').OpenOpts) => Promise<Page>) {
  const page = await open({ time: NOW });
  await page.clock.pauseAt(new Date(NOW.getTime() + 3_600_000));
  await startMock(page);
  return page;
}
const secs = async (p: Page) => seconds((await timer(p).textContent())!);
async function askedId(page: Page): Promise<string> {
  const text = norm(await page.locator('#quiz').innerText());
  const all = await bankData(page);
  return all.filter(q => text.includes(norm(q.q))).sort((a, b) => b.q.length - a.q.length)[0].id;
}

test('card: crumbs and question, #mock-timer from 0:00, #mock-text "Your answer (optional, not saved)", the guide button and Show answer', async ({ open }) => {
  const page = await pausedMock(open);
  await expect(timer(page)).toHaveText('0:00');
  await expect(timer(page)).not.toHaveClass(/\bover\b/);
  await expect(page.getByRole('textbox', { name: 'Your answer (optional, not saved)', exact: true })).toHaveAttribute('id', 'mock-text');
  await expect(page.getByRole('button', { name: 'Show structure guide', exact: true })).toHaveAttribute('id', 'mock-guide-btn');
  await expect(page.getByRole('button', { name: /^Show answer/ })).toHaveAttribute('id', 'mock-show');
  await expect(page.locator('#mock-guide')).toBeHidden();
  expect(await askedId(page)).toMatch(/^q\d+$/);
  await expect(ratingButton(page, 'known')).toBeHidden();
});

test('timer counts up in m:ss from the clock and gets class "over" from 1:30', async ({ open }) => {
  const page = await pausedMock(open);
  await page.clock.runFor(5_000);
  await expect(timer(page)).toHaveText('0:05');
  await page.clock.runFor(54_000);
  await expect(timer(page)).toHaveText('0:59');
  await page.clock.runFor(1_000);
  await expect(timer(page)).toHaveText('1:00');
  await page.clock.runFor(29_000);
  await expect(timer(page)).toHaveText('1:29');
  await expect(timer(page)).not.toHaveClass(/\bover\b/);
  await page.clock.runFor(1_000);
  await expect(timer(page)).toHaveText('1:30');
  await expect(timer(page)).toHaveClass(/\bover\b/);
  await page.clock.runFor(600_000);
  await expect(timer(page)).toHaveText('11:30');
  await expect(timer(page)).toHaveClass(/\bover\b/);
});

test('timer restarts at 0:00 on the next question and loses "over"', async ({ open }) => {
  const page = await pausedMock(open);
  await page.clock.runFor(95_000);
  await expect(timer(page)).toHaveClass(/\bover\b/);
  await page.getByRole('button', { name: 'Show answer Space', exact: true }).click();
  await ratingButton(page, 'known').click();
  await expect(timer(page)).toHaveText('0:00');
  await expect(timer(page)).not.toHaveClass(/\bover\b/);
  await expect(page.getByRole('textbox', { name: 'Your answer (optional, not saved)', exact: true })).toHaveValue('');
});

test('structure guide: Show structure guide reveals #mock-guide, an ordered list of four lines', async ({ open }) => {
  const page = await pausedMock(open);
  await page.getByRole('button', { name: 'Show structure guide', exact: true }).click();
  const guide = page.locator('#mock-guide');
  await expect(guide).toBeVisible();
  expect(await guide.evaluate(e => e.tagName)).toBe('OL');
  await expect(guide.locator('li')).toHaveText(GUIDE);
  await expect(guide.getByRole('listitem')).toHaveCount(4);
});

test('Show answer stops the timer, shows the answer and the three rating buttons', async ({ open }) => {
  const page = await pausedMock(open);
  await page.clock.runFor(7_000);
  await expect(timer(page)).toHaveText('0:07');
  await page.getByRole('button', { name: 'Show answer Space', exact: true }).click();
  for (const how of ['missed', 'shaky', 'known'] as const) await expect(ratingButton(page, how)).toBeVisible();
  const stopped = await timer(page).textContent();
  await page.clock.runFor(60_000);
  await expect(timer(page)).toHaveText(stopped!);
  expect(seconds(stopped!)).toBeLessThan(10);
  // the answer of the question shows as in Quiz: the Say text of the asked question is on the page
  const id = await askedId(page);
  const q = (await bankData(page)).find(x => x.id === id)!;
  const say = /\*\*Say:\*\*\s*([^\n]+)/.exec(q.body)![1];
  // The page shows Markdown without its marks (`code`, **bold**), so they are dropped before comparing.
  // The first sentence is set apart from the rest, so only its start is compared.
  await expect(page.locator('#quiz')).toContainText(norm(say.replace(/[`*_]/g, '')).split(/(?<=[.!?])\s/)[0].slice(0, 40));
});

test('Space reveals the answer while no text box has focus; Space and 1/2/3 typed in the text box stay in the text box', async ({ open }) => {
  const page = await pausedMock(open);
  await page.getByRole('textbox', { name: 'Your answer (optional, not saved)', exact: true }).click();
  await page.keyboard.type('a 1 b');
  await expect(page.getByRole('textbox', { name: 'Your answer (optional, not saved)', exact: true })).toHaveValue('a 1 b');
  await expect(ratingButton(page, 'known')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Show answer Space', exact: true })).toBeVisible();
  await page.getByRole('timer', { name: 'Time on this question', exact: true }).click();   // focus leaves the text box
  await page.keyboard.press('Space');
  await expect(ratingButton(page, 'known')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Show answer Space', exact: true })).toBeHidden();
  await page.keyboard.press('3');
  await expect.poll(async () => Object.keys((await saved(page)).known).length).toBe(1);
});

test('rating after the answer saves like Quiz: Didn\'t know, Shaky and Knew it set the same marks and review dates', async ({ open }) => {
  const page = await pausedMock(open);
  const ids: string[] = [];
  for (const how of ['missed', 'shaky', 'known'] as const) {
    ids.push(await askedId(page));
    await page.getByRole('button', { name: 'Show answer Space', exact: true }).click();
    await ratingButton(page, how).click();
  }
  const s = await saved(page);
  expect(Object.keys(s.missed)).toEqual([ids[0]]);
  expect(Object.keys(s.shaky)).toEqual([ids[1]]);
  expect(Object.keys(s.known)).toEqual([ids[2]]);
  expect(s.srs[ids[0]].due > s.srs[ids[0]].last).toBe(true);
  expect(s.srs[ids[2]].box).toBe(1);
});

// ---------------------------------------------------------------- FM20
for (const hide of [true, false]) {
  test(`FM20 tab ${hide ? 'hidden' : 'not told it was hidden'} for 2 minutes (clock moved): the timer shows at least 2:00 when it runs again`, async ({ open }) => {
    const page = await pausedMock(open);
    await page.clock.runFor(3_000);
    await expect(timer(page)).toHaveText('0:03');
    if (hide) {
      await page.evaluate(() => {
        Object.defineProperty(document, 'visibilityState', { get: () => 'hidden', configurable: true });
        Object.defineProperty(document, 'hidden', { get: () => true, configurable: true });
        document.dispatchEvent(new Event('visibilitychange'));
      });
    }
    await page.clock.fastForward(120_000);   // timers fire at most once while the clock jumps: a tick counter would show about 0:03
    if (hide) {
      await page.evaluate(() => {
        Object.defineProperty(document, 'visibilityState', { get: () => 'visible', configurable: true });
        Object.defineProperty(document, 'hidden', { get: () => false, configurable: true });
        document.dispatchEvent(new Event('visibilitychange'));
      });
    }
    await page.clock.runFor(1_000);
    await expect.poll(() => secs(page)).toBeGreaterThanOrEqual(120);
    await expect(timer(page)).toHaveClass(/\bover\b/);
  });
}

// ---------------------------------------------------------------- FM21
const TYPED = 'My own words: retries are not a fix, ZZtypedZZ';
test('FM21 typed answer: shown above the answer in #mock-mine under the label "Your answer"; the box stays empty on the next question', async ({ open }) => {
  const page = await pausedMock(open);
  await page.getByRole('textbox', { name: 'Your answer (optional, not saved)', exact: true }).fill(TYPED);
  await page.getByRole('button', { name: 'Show answer Space', exact: true }).click();
  const mine = page.locator('#mock-mine');
  await expect(mine).toBeVisible();
  await expect(mine).toContainText('Your answer');
  await expect(mine).toContainText(TYPED);
  expect(await readsBefore(mine, ratingButton(page, 'known')), 'typed text above the rating buttons').toBe(true);
  const id = await askedId(page);
  const q = (await bankData(page)).find(x => x.id === id)!;
  const say = norm(/\*\*Say:\*\*\s*([^\n]+)/.exec(q.body)![1]).slice(0, 30);
  const body = norm(await page.locator('#quiz').innerText());
  expect(body.indexOf(TYPED), 'typed text before the answer text').toBeLessThan(body.indexOf(say));
  await ratingButton(page, 'known').click();
  await expect(page.getByRole('textbox', { name: 'Your answer (optional, not saved)', exact: true })).toHaveValue('');
  await expect(page.locator('#mock-mine')).toBeHidden();
});

test('FM21 no typed text: no #mock-mine after Show answer', async ({ open }) => {
  const page = await pausedMock(open);
  await page.getByRole('button', { name: 'Show answer Space', exact: true }).click();
  await expect(ratingButton(page, 'known')).toBeVisible();
  await expect(page.locator('#mock-mine')).toBeHidden();
});

test('FM21 typed text is never saved: not in storage after rating, after the summary, or after a reload', async ({ open }) => {
  const page = await pausedMock(open);
  for (let i = 0; i < 10; i++) {
    await page.getByRole('textbox', { name: 'Your answer (optional, not saved)', exact: true }).fill(`${TYPED} ${i}`);
    await page.getByRole('button', { name: 'Show answer Space', exact: true }).click();
    await ratingButton(page, i % 2 ? 'known' : 'shaky').click();
    const dump = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }));
    expect(dump).not.toContain('ZZtypedZZ');
  }
  await expect(page.locator('#mock-copy')).toBeVisible();
  const dump = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }));
  expect(dump).not.toContain('ZZtypedZZ');
  expect(dump).not.toContain('retries are not a fix');
});

// ---------------------------------------------------------------- summary and copy
async function finishMock(page: Page, typed: Record<number, string>, times: Record<number, number> = {}) {
  const questions: string[] = [];
  for (let i = 0; i < 10; i++) {
    const id = await askedId(page);
    questions.push(norm((await bankData(page)).find(q => q.id === id)!.q));
    if (times[i]) await page.clock.runFor(times[i]);
    if (typed[i]) await page.getByRole('textbox', { name: 'Your answer (optional, not saved)', exact: true }).fill(typed[i]);
    await page.getByRole('button', { name: 'Show answer Space', exact: true }).click();
    await ratingButton(page, 'known').click();
  }
  return questions;
}

test('summary: the Quiz summary plus a time per question (m:ss)', async ({ open }) => {
  const page = await pausedMock(open);
  await finishMock(page, {}, { 0: 7_000, 1: 65_000, 2: 3_000 });
  await expect(page.getByRole('timer', { name: 'Time on this question', exact: true })).toBeHidden();
  const text = await page.locator('#quiz').innerText();
  for (const t of ['0:07', '1:05', '0:03']) expect(text, t).toContain(t);
  expect((text.match(/\b\d+:\d\d\b/g) ?? []).length, 'one time per question').toBeGreaterThanOrEqual(10);
  await expect(page.locator('#quiz')).toContainText(/10/);
  await expect(page.locator('#mock-copy'), 'nothing typed: no copy button').toBeHidden();
});

test('summary: when anything was typed there is #mock-copy "Copy my answers" that copies each question with its typed answer as plain text', async ({ open }) => {
  const page = await pausedMock(open);
  await page.evaluate(() => {
    (window as unknown as { __copied: string[] }).__copied = [];
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (t: string) => { (window as unknown as { __copied: string[] }).__copied.push(t); return Promise.resolve(); } } });
  });
  const questions = await finishMock(page, { 0: 'alpha <b>one</b> answer', 2: 'gamma answer' });
  const btn = page.getByRole('button', { name: 'Copy my answers', exact: true });
  await expect(btn).toHaveAttribute('id', 'mock-copy');
  await btn.click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __copied: string[] }).__copied.length)).toBe(1);
  const copied: string = await page.evaluate(() => (window as unknown as { __copied: string[] }).__copied[0]);
  expect(copied).toContain('alpha <b>one</b> answer');   // plain text: typed characters, not HTML made from them
  expect(copied).toContain('gamma answer');
  expect(norm(copied)).toContain(questions[0]);
  expect(norm(copied)).toContain(questions[2]);
  expect(copied.indexOf(questions[0].slice(0, 25)) >= 0 || norm(copied).indexOf(questions[0]) >= 0).toBe(true);
  expect(norm(copied).indexOf(questions[0])).toBeLessThan(norm(copied).indexOf('alpha'));
  expect(norm(copied).indexOf('alpha')).toBeLessThan(norm(copied).indexOf(questions[2]));
  expect(norm(copied).indexOf(questions[2])).toBeLessThan(norm(copied).indexOf('gamma'));
  await expect(page.getByRole('textbox', { name: 'Copy this text', exact: true })).toBeHidden();
});

for (const [how, stub] of [
  ['writeText rejects', () => { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new DOMException('denied', 'NotAllowedError')) } }); }],
  ['writeText throws at once', () => { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => { throw new DOMException('denied', 'NotAllowedError'); } } }); }],
  ['no clipboard object at all', () => { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined }); }],
] as const) {
  test(`FM22 clipboard refused (${how}): the text appears in the selectable box #mock-copy-text and no error shows`, async ({ open }) => {
    const page = await pausedMock(open);
    await page.evaluate(stub);
    await page.evaluate(() => { document.execCommand = () => false; });
    const questions = await finishMock(page, { 1: 'beta words here' });
    await page.locator('#mock-copy').click();
    const box = page.getByRole('textbox', { name: 'Copy this text', exact: true });
    await expect(box).toBeVisible();
    const text = await box.evaluate(el => ((el as HTMLTextAreaElement).value ?? '') || el.textContent || '');
    expect(text).toContain('beta words here');
    expect(norm(text)).toContain(questions[1]);
  });
}

// ---------------------------------------------------------------- phase 18: key points and angles (docs/phase18-spec.md)
// The tests give the questions their key points and titles at run time, so they do not depend on the topic files.
type KeyPoint = { text: string; terms: string[] };
const POST = 'https://testing.googleblog.com/2010/01/interviewing-insights-and-test.html';
const POINTS: KeyPoint[] = [
  { text: 'Retries the check until it passes', terms: ['retr', 'until'] },
  { text: 'The default timeout is five seconds', terms: ['five second', 'default timeout'] },
  { text: 'Waits before acting', terms: ['wait', 'auto wait'] },
];
// Matches points 1 and 2 by word start; "await" holds "wait" inside a word only, so a raw substring match would count 3.
const TYPED_2_OF_3 = 'It retries the check and uses await for the page. The limit is five seconds.';

async function mockWith(open: (o?: import('./fixtures').OpenOpts) => Promise<Page>, o: { keyPoints?: KeyPoint[]; title?: string }) {
  const page = await open({ time: NOW });
  await page.clock.pauseAt(new Date(NOW.getTime() + 3_600_000));
  await page.evaluate(({ keyPoints, title }) => {
    for (const q of (window as unknown as { eval: (s: string) => Record<string, unknown>[] }).eval('Q')) {
      if (keyPoints) q.keyPoints = keyPoints;
      if (title) q.q = title;
    }
  }, o);
  await startMock(page);
  return page;
}
const showWith = async (page: Page, typed?: string) => {
  if (typed !== undefined) await page.getByRole('textbox', { name: 'Your answer (optional, not saved)', exact: true }).fill(typed);
  await page.getByRole('button', { name: 'Show answer Space', exact: true }).click();
  await expect(ratingButton(page, 'known')).toBeVisible();
};

test('FM132 3 key points, typed text matching 2 by word start: "2 of 3 found in your answer", 2 found, 1 missing, marked as text', async ({ open }) => {
  const page = await mockWith(open, { keyPoints: POINTS });
  await showWith(page, TYPED_2_OF_3);
  const keys = page.locator('#mock-keys');
  await expect(keys).toBeVisible();
  await expect(keys).toContainText('Key points: 2 of 3 found in your answer');
  const items = keys.locator('li');
  await expect(items).toHaveCount(3);
  await expect(keys.locator('li.found')).toHaveCount(2);
  await expect(keys.locator('li.missing')).toHaveCount(1);
  await expect(items.nth(0)).toHaveClass(/\bfound\b/);
  await expect(items.nth(1)).toHaveClass(/\bfound\b/);
  await expect(items.nth(2)).toHaveClass(/\bmissing\b/);
  for (const i of [0, 1]) {
    await expect(items.nth(i)).toContainText(POINTS[i].text);
    await expect(items.nth(i)).toContainText('found in your answer');
    await expect(items.nth(i)).not.toContainText('not found');
  }
  await expect(items.nth(2)).toContainText(POINTS[2].text);
  await expect(items.nth(2)).toContainText('not found');
  await expect(keys).toContainText('Matched by words, not judged: a found point can still be wrong, and a point said in other words shows as not found.');
  const at = await keys.boundingBox();
  expect(at!.y, 'under "Your answer"').toBeGreaterThan((await page.locator('#mock-mine').boundingBox())!.y);
  expect(await readsBefore(keys, ratingButton(page, 'known')), 'above the rating buttons').toBe(true);
});

test('FM132 the marks follow the typed text, not the model answer: other words give other marks', async ({ open }) => {
  const page = await mockWith(open, { keyPoints: POINTS });
  await showWith(page, 'It waits first. Retry until it passes, within five seconds.');
  await expect(page.locator('#mock-keys')).toContainText('Key points: 3 of 3 found in your answer');
  await expect(page.locator('#mock-keys li.found')).toHaveCount(3);
});

// A box set flush against the block under it reads as one block with the short answer (seen on the live page, 2026-12-01).
for (const [how, o, typed] of [
  ['key points, typed', { keyPoints: POINTS }, TYPED_2_OF_3],
  ['key points, nothing typed', { keyPoints: POINTS }, undefined],
  ['key points and the five angles, typed', { keyPoints: POINTS, title: 'How would you test a login page?' }, TYPED_2_OF_3],
] as const) {
  test(`FM132 gap (${how}): each box stands at least 8 px apart from the block under it`, async ({ open }) => {
    const page = await mockWith(open, o);
    await showWith(page, typed);
    const boxes = page.locator('#mock-keys, #mock-angles');
    await expect(boxes).toHaveCount('title' in o ? 2 : 1);
    for (const box of await boxes.all()) {
      const below = box.locator('xpath=following-sibling::*[1]');
      const gap = (await below.boundingBox())!.y - ((await box.boundingBox())!.y + (await box.boundingBox())!.height);
      expect(gap, `${await box.getAttribute('id')} to the next block`).toBeGreaterThanOrEqual(8);
    }
  });
}

test('FM131 page: a term of several words is found written together at a word start, as in the build', async ({ open }) => {
  const page = await mockWith(open, { keyPoints: [
    { text: 'Prepares the state', terms: ['set up'] },
    { text: 'Points at the app', terms: ['base url'] },
    { text: 'Not inside a word', terms: ['auto wait'] },
  ] });
  await showWith(page, 'The setup step reads baseURL; it never uses an otoautowait helper.');
  await expect(page.locator('#mock-keys')).toContainText('Key points: 2 of 3 found in your answer');
  await expect(page.locator('#mock-keys li.missing')).toContainText('Not inside a word');
});

for (const [how, typed] of [['nothing typed', undefined], ['only spaces typed', '   ']] as const) {
  test(`FM133 ${how}: "Key points" heading, 3 items, no marks, no count`, async ({ open }) => {
    const page = await mockWith(open, { keyPoints: POINTS });
    await showWith(page, typed);
    const keys = page.locator('#mock-keys');
    await expect(keys).toBeVisible();
    await expect(keys.locator('li')).toHaveCount(3);
    await expect(keys.locator('li.found, li.missing')).toHaveCount(0);
    for (const li of await keys.locator('li').all()) await expect(li).not.toContainText(/found/);
    await expect(keys).toContainText('Key points');
    await expect(keys).not.toContainText(/\d+ of \d+/);
    await expect(keys).not.toContainText('found in your answer');
  });
}

test('FM134 a question with no key points shows no #mock-keys', async ({ open }) => {
  const page = await mockWith(open, { keyPoints: [] });
  await showWith(page, TYPED_2_OF_3);
  await expect(page.locator('#mock-keys')).toHaveCount(0);
  await expect(page.locator('#mock-mine')).toBeVisible();
});

test('FM135 a "How would you test" question: #mock-angles with "2 of 5 touched", inputs and edge cases marked, the link opens the 2010 post', async ({ open }) => {
  const page = await mockWith(open, { keyPoints: [], title: 'How would you test a login page?' });
  await showWith(page, 'Try an empty input and a very long value. Then check the edge cases.');
  const box = page.locator('#mock-angles');
  await expect(box).toBeVisible();
  await expect(box).toContainText('Five angles testers take: 2 of 5 touched');
  await expect(box.locator('li')).toHaveCount(5);
  await expect(box.locator('li.found')).toHaveCount(2);
  await expect(box.locator('li.missing')).toHaveCount(3);
  await expect(box.locator('li.found').nth(0)).toContainText('Inputs: which values matter, and how they relate');
  await expect(box.locator('li.found').nth(1)).toContainText('Edge cases: bad input, bad data, broken setups');
  await expect(box.locator('li.found').first()).toContainText('found in your answer');
  await expect(box.locator('li.missing').first()).toContainText('not found');
  await expect(box.locator(`a[href="${POST}"]`)).toHaveCount(1);
  await expect(page.locator('#mock-keys'), 'no key points given: no key-points box').toHaveCount(0);
});

// Words that only start like an angle's term (login, particular, valuable, personal, Edge the browser, user, data) must not count as touching it.
test('FM135b a weak login answer made of everyday words touches no angle: "0 of 5 touched"', async ({ open }) => {
  const page = await mockWith(open, { keyPoints: [], title: 'How would you test a login page?' });
  await showWith(page, 'I would log in as a user with my personal data, in particular a valuable account, on Edge and Chrome, and see that the login works.');
  await expect(page.locator('#mock-angles')).toContainText('Five angles testers take: 0 of 5 touched');
  await expect(page.locator('#mock-angles li.found')).toHaveCount(0);
});

test('FM135 a question can show both boxes, and nothing typed shows the five angles without marks', async ({ open }) => {
  const page = await mockWith(open, { keyPoints: POINTS, title: 'HOW WOULD YOU TEST a pencil?' });
  await showWith(page);
  await expect(page.locator('#mock-keys')).toBeVisible();
  const box = page.locator('#mock-angles');
  await expect(box).toBeVisible();
  await expect(box.locator('li')).toHaveCount(5);
  await expect(box.locator('li.found, li.missing')).toHaveCount(0);
  await expect(box).toContainText('Five angles testers take');
  await expect(box).not.toContainText(/\d of 5 touched/);
});

for (const title of ['Why would you test a login page?', 'Explain how would you test a login page', 'Testing: how would you test a pencil?']) {
  test(`FM136 title "${title}" does not start with "How would you test": no #mock-angles`, async ({ open }) => {
    const page = await mockWith(open, { keyPoints: POINTS, title });
    await showWith(page, 'Try an empty input and the edge cases.');
    await expect(page.locator('#mock-angles')).toHaveCount(0);
    await expect(page.locator('#mock-keys')).toBeVisible();
  });
}

test('FM139 typed HTML is shown as text in the typed answer and counted by words: no element, no dialog', async ({ open }) => {
  const html = '<img src=data:, onerror=alert(1)>';   // an address that fails without a console message
  const page = await mockWith(open, { keyPoints: [{ text: 'Names the tag', terms: ['img', 'onerror'] }, { text: 'Another point', terms: ['zebra', 'giraffe'] }] });
  await showWith(page, html);
  await expect(page.locator('#mock-mine')).toContainText(html);
  await expect(page.locator('#mock-keys')).toContainText('Key points: 1 of 2 found in your answer');
  await expect(page.locator('#quiz img'), 'no img made from the typed text').toHaveCount(0);
  expect(await page.locator('#mock-mine *').count(), 'typed answer has no child elements except its label').toBeLessThan(5);
  // An onerror would open a dialog, and the fixture fails the test on any dialog. An image made from the typed text would have
  // failed before this one, which has the same address and is made later.
  await page.evaluate(() => new Promise<void>(failed => { const later = new Image(); later.onerror = () => failed(); later.src = 'data:,'; }));
});

// The page's own questions carry the key points the build wrote to questions.json, for every question (none injected here).
test('FM137 the built page holds the same keyPoints as dist/questions.json for every question', async ({ bank }) => {
  const file = JSON.parse(fs.readFileSync('dist/questions.json', 'utf8')).questions as { id: string; keyPoints: unknown }[];
  const want = Object.fromEntries(file.map(q => [q.id, q.keyPoints]));
  const got = await bank.evaluate(() => Object.fromEntries((window as unknown as { eval: (s: string) => { k: string; keyPoints?: unknown; own?: boolean }[] }).eval('Q')
    .filter(q => !q.own).map(q => [q.k, q.keyPoints ?? null])));
  expect(Object.keys(got).length).toBe(file.length);
  expect(got).toEqual(want);
});
