// Phase 8, session B, idea 77: Copy prompt for any chat (docs/phase8-spec.md, "77 Copy prompt", failure modes 64 to 70,
// and the prompt parts of 71 and 72). Written from the spec, the older specs and the question files only.
// "FMn" is failure mode n of docs/phase8-spec.md. The expected prompt is built here from topics/, never from the page.
import fs from 'node:fs';
import type { Page } from '@playwright/test';
import { test, expect, load, reload, PAGE_URL, currentId } from './fixtures';
import { card, seedWith, openSetup, modeBtn, tierBtn, sizeBtn, startBtn, skipKnown } from './phase6-helpers';
import { upgraded } from './code-helpers';
import { bankQ, byId, NO_FU, knownExcept, showBtn, askedId, startExam, lowestContrast, type PQ } from './phase8-helpers';

// A missing page part fails an action after 5 s with its locator named, not at the end of the test timeout.
test.use({ actionTimeout: 5_000 });

const THEMES = ['light', 'dark'] as const;
const INTRO = 'I am practising for a QA job interview. Compare my answer with the model answer below. Tell me what I got right, what is missing or wrong, and how to say it better in an interview. Keep it short.';
const FILL = '(write your answer here)';
const OK_STATUS = 'Prompt copied. Paste it into any chat.';
const REFUSED_STATUS = 'Copy the text above.';

// ---- the prompt, built by the rules of the spec ----
const LABEL = /^\*\*(Say|Starter|What you receive|In the slot|Trap|Full process|Follow-ups|Source):\*\*/;
function split(body: string): { before: string; parts: Record<string, string> } {
  const parts: Record<string, string> = {};
  const before: string[] = [];
  let key = '';
  // The question's last line "Verified: ..." is not part of its Markdown on the page (docs/phase11-spec.md, section 1).
  for (const l of body.replace(/\nVerified: [^\n]*\s*$/, '').split('\n')) {
    const m = LABEL.exec(l);
    if (m) { key = m[1]; parts[key] = l.slice(m[0].length); } else if (key) parts[key] += '\n' + l; else if (!/^Topic: /.test(l)) before.push(l);
  }
  for (const k of Object.keys(parts)) parts[k] = parts[k].trim();
  return { before: before.join('\n').trim(), parts };
}
function build(title: string, given: string, model: string[], trap: string, full: string, mine: string): string {
  const blocks = [INTRO];
  const add = (label: string, text: string) => { if (text.trim()) blocks.push(`${label}\n${text.trim()}`); };
  add('Question:', title);
  add('Given:', given);
  add('Model answer:', model.map(t => t.trim()).filter(Boolean).join('\n\n'));
  add('Common trap:', trap);
  add('Full explanation:', full);
  blocks.push(`My answer:\n${mine.trim() || FILL}`);
  return blocks.join('\n\n');
}
function promptOf(q: PQ, mine = FILL): string {
  const { before, parts } = split(q.body);
  return build(q.title, parts['Starter'] || parts['What you receive'] || '', [before, parts['Say'] ?? '', parts['In the slot'] ?? ''], parts['Trap'] ?? '', parts['Full process'] ?? '', mine);
}
const cardPromptOf = (question: string, answer: string, mine = FILL) => build(question, '', [answer], '', '', mine);

// ---- the questions the tests use, chosen from the question files by their parts ----
const has = (q: PQ, ...k: string[]) => k.every(x => split(q.body).parts[x]);
const lacks = (q: PQ, ...k: string[]) => k.every(x => !split(q.body).parts[x]);
const PLAIN = bankQ.filter(q => lacks(q, 'Starter', 'What you receive'));
const Q_FULL = PLAIN.find(q => has(q, 'Say', 'Trap', 'Full process', 'Follow-ups', 'Source'))!;                 // q0001 today
const Q_NO_TRAP = PLAIN.find(q => has(q, 'Say', 'Full process') && lacks(q, 'Trap'))!;
const Q_NO_FULL = PLAIN.find(q => has(q, 'Say', 'Trap') && lacks(q, 'Full process'))!;
const Q_NICHE = PLAIN.find(q => q.tier === 'Niche' && has(q, 'Say', 'Trap', 'Full process'))!;
const Q_WYR = bankQ.find(q => has(q, 'What you receive') && lacks(q, 'Starter'))!;                           // a task with no starter code
const Q_TASK = bankQ.find(q => q.file === '13-live-coding' && has(q, 'Starter', 'Say', 'In the slot', 'Trap', 'Full process'))!;   // q1013 today
const Q_PREDICT = bankQ.find(q => q.title.includes('What does this print?'))!;
const Q_LONG = bankQ.map(q => [q, Math.max(...q.body.split('\n').map(l => l.length))] as const).sort((a, b) => b[1] - a[1])[0][0];   // the widest lines

// ---- parts of the page ----
const btn = (p: Page) => p.getByRole('button', { name: 'Copy prompt for a chat', exact: true });
const box = (p: Page) => p.getByRole('textbox', { name: 'Prompt for a chat', exact: true });
const status = (p: Page) => p.locator('.prompt-status');
const editor = (p: Page) => p.locator('.editor').getByRole('textbox', { name: 'Code editor', exact: true });
const gsearch = (p: Page) => p.locator('#gsearch');
// A fresh load of Learn on a bank question (a hop through about:blank so the page reads the address on load).
async function learnAt(page: Page, id: string) {
  await page.goto('about:blank');
  await load(page, PAGE_URL + '#' + id);
  await expect(page.locator('#learn')).toBeVisible();
  expect(await currentId(page)).toBe(id);
}
// Presses the button and returns the prompt text.
async function press(page: Page): Promise<string> {
  await btn(page).click();
  await expect(box(page)).toBeVisible();
  return box(page).inputValue();
}
async function stubClipboard(page: Page, ok: boolean) {
  await page.addInitScript(accept => {
    Object.defineProperty(Navigator.prototype, 'clipboard', {
      configurable: true,
      get: () => ({ writeText: () => (accept ? Promise.resolve() : Promise.reject(new DOMException('denied', 'NotAllowedError'))), readText: () => Promise.reject(new DOMException('denied', 'NotAllowedError')) }),
    });
    if (!accept) document.execCommand = () => false;
  }, ok);
}
// "No request": the test lets every timer of the next minute fire, then sends this request last and waits for its answer.
// A request of the page would stand before it in the list. Needs page.clock.install() before the page loads.
const OWN = 'http://sent-by-the-test.invalid/';
async function sendOwn(page: Page) {
  await page.clock.runFor(60_000);
  await page.route(OWN, r => r.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': '*' } }));
  await page.evaluate(url => fetch(url), OWN);
}
// The one question the seeded progress leaves open, so a round shows it at once: it has no follow-up chain.
const oneLeft = () => seedWith({ known: knownExcept([NO_FU.id]) });

// =====================================================================================================
// The prompt text (FM64, FM65, FM66, FM68)
// =====================================================================================================
test.describe('Prompt text', () => {

  test('FM64: Learn, a question with Say, Trap, Full process and follow-ups: the prompt is built from the file and ends with the fill-in line', async ({ bank: page }) => {
    for (const q of [Q_FULL, Q_NO_TRAP, Q_NO_FULL, Q_NICHE, Q_WYR, Q_TASK, Q_PREDICT, NO_FU]) expect(q, 'the test found its questions in topics/').toBeTruthy();
    expect(promptOf(Q_FULL).startsWith(INTRO + '\n\nQuestion:\n' + Q_FULL.title + '\n\nModel answer:\n')).toBe(true);
    await learnAt(page, Q_FULL.id);
    await expect(btn(page)).toHaveCount(1);
    await expect(btn(page)).toHaveText('Copy prompt for a chat');
    await expect(box(page)).toHaveCount(0);
    await btn(page).click();
    const field = page.getByRole('textbox', { name: 'Prompt for a chat', exact: true });
    await expect(field).toBeVisible();
    await expect(field).toHaveValue(promptOf(Q_FULL));
    const text = await field.inputValue();
    expect(text.endsWith('My answer:\n' + FILL), 'no newline after the last line').toBe(true);
    expect(text).not.toContain(Q_FULL.followUps[0].q);       // Follow-ups stay out
    expect(text).not.toContain('Follow-ups');
    expect(text).not.toMatch(/\*\*(Source|Say|Trap|Full process):\*\*/);
    expect(text).not.toContain('Topic:');
    const sel = await field.evaluate((el: HTMLTextAreaElement) => ({ start: el.selectionStart, end: el.selectionEnd, len: el.value.length, ro: el.readOnly }));
    expect(sel, 'read-only, all text selected').toEqual({ start: 0, end: sel.len, len: sel.len, ro: true });
    await expect(status(page)).toHaveAttribute('role', 'status');
    await expect(status(page)).toHaveText(new RegExp(`^(${OK_STATUS.replace(/\./g, '\\.')}|${REFUSED_STATUS.replace(/\./g, '\\.')})$`));
  });

  for (const [what, pick] of [['no Trap', () => Q_NO_TRAP], ['no Full process', () => Q_NO_FULL], ['Niche tier', () => Q_NICHE]] as const) {
    test(`FM64: a question with ${what}: a block with no text is left out, the others stay`, async ({ bank: page }) => {
      const q = pick();
      await learnAt(page, q.id);
      const text = await press(page);
      expect(text).toBe(promptOf(q));
      if (what === 'no Trap') expect(text).not.toContain('Common trap:');
      if (what === 'no Full process') expect(text).not.toContain('Full explanation:');
    });
  }

  test('FM64: with no Starter the Given block holds the What you receive part', async ({ bank: page }) => {
    await learnAt(page, Q_WYR.id);
    const text = await press(page);
    expect(text).toBe(promptOf(Q_WYR));
    expect(text).toContain('\n\nGiven:\n' + split(Q_WYR.body).parts['What you receive']);
  });

  test('FM64: pressing again builds the prompt again, and one box stays', async ({ bank: page }) => {
    await learnAt(page, Q_FULL.id);
    await press(page);
    await press(page);
    await expect(box(page)).toHaveCount(1);
    await expect(box(page)).toHaveValue(promptOf(Q_FULL));
  });

  test('FM65: a task with starter code: Given is the Starter part, Model answer joins Say and In the slot, untouched code gives the fill-in line', async ({ bank: page }) => {
    await learnAt(page, Q_TASK.id);
    await expect(editor(page)).toBeVisible();
    const text = await press(page);
    const parts = split(Q_TASK.body).parts;
    expect(text).toBe(promptOf(Q_TASK));
    expect(text).toContain('\n\nGiven:\n' + parts['Starter'] + '\n\nModel answer:\n' + parts['Say'] + '\n\n' + parts['In the slot'] + '\n\nCommon trap:\n');
    expect(text.endsWith('\n\nMy answer:\n' + FILL), 'the starter code is not the answer').toBe(true);
  });

  test('FM65: after the code in the editor is changed, My answer is that code, and pressing again rebuilds', async ({ bank: page }) => {
    await learnAt(page, Q_TASK.id);
    await upgraded(page);   // the page swaps its plain text area for the code editor; what is typed during the swap can get lost
    expect(await press(page)).toBe(promptOf(Q_TASK));
    const code = '// my own solution\nconst answer = 42;';
    await editor(page).fill(code);
    await btn(page).click();
    await expect(box(page)).toHaveValue(promptOf(Q_TASK, code));
    expect(await box(page).inputValue()).toMatch(/\n\nMy answer:\n\/\/ my own solution\nconst answer = 42;$/);
  });

  test('FM64: a prediction box with text is My answer; a blank prediction gives the fill-in line', async ({ bank: page }) => {
    await page.goto('about:blank');
    await load(page, PAGE_URL + '#' + Q_PREDICT.id);
    await page.locator('summary', { hasText: 'Show the answer' }).click();   // Learn folds the answer of a predict question
    const prediction = page.locator('.predict').getByRole('textbox', { name: 'Your prediction', exact: true });
    await expect(prediction).toBeVisible();
    expect(await press(page)).toBe(promptOf(Q_PREDICT));
    await prediction.fill('   \n ');
    expect(await press(page), 'blank is no answer').toBe(promptOf(Q_PREDICT));
    await prediction.fill('  1, 2, 3  ');
    expect(await press(page)).toBe(promptOf(Q_PREDICT, '1, 2, 3'));
  });

  test('FM66: a mock interview with a typed answer: My answer is that text, trimmed', async ({ open }) => {
    const page = await open({ seed: oneLeft() });
    await openSetup(page);
    await modeBtn(page, 'mock').click();
    await skipKnown(page).check();
    await tierBtn(page, 'all').click();
    await sizeBtn(page, '10').click();
    await startBtn(page).click();
    await expect(page.getByRole('textbox', { name: 'Your answer (optional, not saved)', exact: true })).toBeVisible();
    const q = byId.get(await askedId(page))!;
    await page.getByRole('textbox', { name: 'Your answer (optional, not saved)', exact: true }).fill('  I would explain it in two steps.\nFirst the idea, then an example.  ');
    await page.getByRole('button', { name: 'Show answer Space', exact: true }).click();
    expect(await press(page)).toBe(promptOf(q, 'I would explain it in two steps.\nFirst the idea, then an example.'));
  });

  test('FM66: a mock interview on own cards: the typed answer is in the prompt on the second card too', async ({ open }) => {
    const page = await open({ seed: seedWith({ cards: { u001: card('First card?', 'Model one'), u002: card('Second card?', 'Model two') } }) });
    await openSetup(page);
    await modeBtn(page, 'mock').click();
    await page.locator('#quiz').getByRole('button', { name: /^My cards/ }).click();
    await sizeBtn(page, 'All').click();
    await startBtn(page).click();
    for (const mine of ['My first answer', 'My second answer']) {
      await page.getByRole('textbox', { name: 'Your answer (optional, not saved)', exact: true }).fill(mine);
      await page.getByRole('button', { name: 'Show answer Space', exact: true }).click();
      expect(await press(page)).toContain(`My answer:\n${mine}`);
      await page.getByRole('button', { name: /^Shaky/ }).click();
    }
  });

  test('FM66: a mock interview with a blank typed answer gives the fill-in line', async ({ open }) => {
    const page = await open({ seed: oneLeft() });
    await openSetup(page);
    await modeBtn(page, 'mock').click();
    await skipKnown(page).check();
    await tierBtn(page, 'all').click();
    await sizeBtn(page, '10').click();
    await startBtn(page).click();
    await expect(page.getByRole('textbox', { name: 'Your answer (optional, not saved)', exact: true })).toBeVisible();
    const q = byId.get(await askedId(page))!;
    await page.getByRole('textbox', { name: 'Your answer (optional, not saved)', exact: true }).fill('  \n  ');
    await page.getByRole('button', { name: 'Show answer Space', exact: true }).click();
    expect(await press(page)).toBe(promptOf(q));
  });

  test('FM68: an own card: only Question, Model answer and My answer', async ({ open }) => {
    const answer = 'Use a **boundary** table.\n\nThen check each row.';
    const page = await open({ seed: seedWith({ cards: { u001: card('How would you test a date field?', answer, 'Acme Corp'), u002: card('A card with no answer yet?', '') } }) });
    await gsearch(page).fill('is:card');
    await page.locator('#gsearch-results .rq-row[data-id="u001"]').click();
    await expect(page.locator('#reader')).toContainText('How would you test a date field?');
    const text = await press(page);
    expect(text).toBe(cardPromptOf('How would you test a date field?', answer));
    expect(text).not.toMatch(/Given:|Common trap:|Full explanation:|Acme/);
    expect(text).toBe(`${INTRO}\n\nQuestion:\nHow would you test a date field?\n\nModel answer:\n${answer}\n\nMy answer:\n${FILL}`);
  });

  test('FM68: a card with an empty answer has no Model answer block', async ({ open }) => {
    const page = await open({ seed: seedWith({ cards: { u001: card('A card with no answer yet?', '') } }) });
    await gsearch(page).fill('is:card');
    await page.locator('#gsearch-results .rq-row[data-id="u001"]').click();
    await expect(page.locator('#reader')).toContainText('A card with no answer yet?');
    const text = await press(page);
    expect(text).toBe(`${INTRO}\n\nQuestion:\nA card with no answer yet?\n\nMy answer:\n${FILL}`);
    expect(text).not.toContain('Model answer:');
  });
});

// =====================================================================================================
// Where the button shows (FM67, FM70)
// =====================================================================================================
test.describe('Where the button shows', () => {

  test('FM67: in a quiz round no button before the answer shows, one after, none on the next question', async ({ open }) => {
    const page = await open();
    await openSetup(page);
    await modeBtn(page, 'quiz').click();
    await tierBtn(page, 'all').click();
    await sizeBtn(page, '10').click();
    await startBtn(page).click();
    await expect(showBtn(page)).toBeVisible();
    await expect(btn(page)).toHaveCount(0);
    await showBtn(page).click();
    await expect(btn(page)).toHaveCount(1);
    await expect(btn(page)).toHaveText('Copy prompt for a chat');
    await page.getByRole('button', { name: /^Shaky/ }).click();
    await expect(showBtn(page)).toBeVisible();
    await expect(btn(page)).toHaveCount(0);
  });

  test('FM67: in a quiz round the prompt holds the question on the card and the fill-in line', async ({ open }) => {
    const page = await open({ seed: oneLeft() });
    await openSetup(page);
    await skipKnown(page).check();
    await tierBtn(page, 'all').click();
    await sizeBtn(page, '10').click();
    await startBtn(page).click();
    await expect(showBtn(page)).toBeVisible();
    const q = byId.get(await askedId(page))!;
    await showBtn(page).click();
    expect(await press(page)).toBe(promptOf(q));
  });

  test('FM67: in a mock interview no button before the answer shows, one after', async ({ open }) => {
    const page = await open({ seed: oneLeft() });
    await openSetup(page);
    await modeBtn(page, 'mock').click();
    await skipKnown(page).check();
    await tierBtn(page, 'all').click();
    await sizeBtn(page, '10').click();
    await startBtn(page).click();
    await expect(page.getByRole('button', { name: 'Show answer Space', exact: true })).toBeVisible();
    await expect(btn(page)).toHaveCount(0);
    await page.getByRole('button', { name: 'Show answer Space', exact: true }).click();
    await expect(btn(page)).toHaveCount(1);
  });

  test('FM67: in the timed exam no button before the answer shows, one after', async ({ open }) => {
    const page = await open({ seed: oneLeft() });
    await startExam(page, { tier: 'all', size: 'All' });
    await expect(showBtn(page)).toBeVisible();
    await expect(btn(page)).toHaveCount(0);
    await showBtn(page).click();
    await expect(btn(page)).toHaveCount(1);
  });

  test('FM70: the cheat sheet has no prompt button and no text Copy prompt', async ({ bank: page }) => {
    await learnAt(page, Q_FULL.id);
    await expect(btn(page), 'Learn has the button, so its absence in the sheet means something').toHaveCount(1);
    await page.getByRole('button', { name: 'Cheat sheet', exact: true }).click();
    await expect(page.locator('#sheet')).toBeVisible();
    await page.locator('#sheet').getByRole('group', { name: 'Questions', exact: true }).getByRole('button', { name: 'Everything', exact: true }).click();
    await expect(page.locator('#sheet .sheet-item').first()).toBeVisible();
    expect(await page.locator('#sheet .sheet-item').count()).toBeGreaterThan(20);
    await expect(page.locator('#sheet .prompt-btn')).toHaveCount(0);
    await expect(page.locator('#sheet .prompt-text')).toHaveCount(0);
    expect(await page.locator('#sheet').innerText()).not.toContain('Copy prompt');
  });

  test('FM70: no row of the Anki file holds Copy prompt', async ({ bank: page }) => {
    await learnAt(page, Q_FULL.id);
    await expect(btn(page), 'Learn has the button, so its absence in the file means something').toHaveCount(1);
    await page.getByRole('button', { name: 'QA Interview Bank', exact: true }).click();
    await expect(page.locator('#anki-btn')).toHaveAccessibleName('Download for Anki');
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download for Anki', exact: true }).click()]);
    const text = fs.readFileSync((await download.path())!, 'utf8');
    expect(text.startsWith('#separator:tab'), 'the Anki file').toBe(true);
    expect(text.length).toBeGreaterThan(100_000);
    expect(text).not.toContain('Copy prompt');
    expect(text).not.toContain('prompt-btn');
  });
});

// =====================================================================================================
// No network, no error (FM69)
// =====================================================================================================
test.describe('Pressing the button', () => {

  test('FM69: pressing the button twice makes no network request and no page error', async ({ watched: page }) => {
    await stubClipboard(page, true);
    await page.clock.install();
    await load(page, PAGE_URL + '#' + Q_FULL.id);
    await expect(btn(page)).toHaveCount(1);
    const requests: string[] = [];
    page.on('request', r => requests.push(r.url()));
    await press(page);
    await expect(status(page)).toHaveText(OK_STATUS);
    await press(page);
    await expect(status(page)).toHaveText(OK_STATUS);
    await sendOwn(page);
    expect(requests, "only the test's own request, sent last").toEqual([OWN]);
  });

  test('FM69: when the clipboard refuses, the status reads Copy the text above., the text stays in the box and nothing errors or goes out', async ({ watched: page }) => {
    await stubClipboard(page, false);
    await page.clock.install();
    await load(page, PAGE_URL + '#' + Q_FULL.id);
    await expect(btn(page)).toHaveCount(1);
    const requests: string[] = [];
    page.on('request', r => requests.push(r.url()));
    expect(await press(page)).toBe(promptOf(Q_FULL));
    await expect(status(page)).toHaveText(REFUSED_STATUS);
    await press(page);
    await expect(status(page)).toHaveText(REFUSED_STATUS);
    await expect(box(page)).toHaveValue(promptOf(Q_FULL));
    await sendOwn(page);
    expect(requests, "only the test's own request, sent last").toEqual([OWN]);
  });
});

// =====================================================================================================
// Screen and contrast (FM71, FM72)
// =====================================================================================================
test.describe('Screen and contrast', () => {

  test('FM71: on a 390 px screen a Learn question with the prompt box causes no sideways scroll @narrow', { tag: '@narrow' }, async ({ bank: page, fitsScreen }) => {
    await learnAt(page, Q_LONG.id);
    await fitsScreen();
    await press(page);
    await expect(status(page)).toBeVisible();
    await fitsScreen();
    await learnAt(page, Q_TASK.id);
    await press(page);
    await fitsScreen();
  });

  for (const theme of THEMES) {
    test(`FM72: .prompt-status (both texts) reaches 4.5:1 in the ${theme} theme`, async ({ open }) => {
      const page = await open({ seed: { ...seedWith({}), 'qa-bank-theme': theme } });
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      for (const [ok, text] of [[true, OK_STATUS], [false, REFUSED_STATUS]] as const) {
        await stubClipboard(page, ok);
        await reload(page);
        await learnAt(page, Q_FULL.id);
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        await press(page);
        await expect(status(page)).toHaveText(text);
        const c = await lowestContrast(page, '.prompt-status');
        expect(c.checked, `.prompt-status "${text}"`).toBeGreaterThan(0);
        expect(c.lowest, `.prompt-status "${text}" in ${theme}`).toBeGreaterThanOrEqual(4.5);
      }
    });
  }
});
