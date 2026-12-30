// Idea 72, the Anki export (docs/phase7-spec.md, "72 Anki export", failure modes 35 to 42). Written from the spec only.
// "FMn" is failure mode n. The file is parsed here with its own quoting rule, never with a split on tabs and newlines.
import fs from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import type { Page } from '@playwright/test';
import { test, expect, bankData, progress } from './fixtures';
import { NOW, KEY, topicRows, card, seedWith, rawStore } from './phase6-helpers';

const HEADER = ['#separator:tab', '#html:true', '#notetype:Basic', '#deck:QA Interview Bank', '#guid column:1', '#tags column:4', '#if matches:update current', '#columns:GUID\tFront\tBack\tTags'];
const NAME = 'qa-interview-bank-anki-2026-01-15.txt';

// ---- the parser of the format: tab between fields, every field in double quotes, "" for a quote, newlines allowed inside ----
function parseRows(data: string): string[][] {
  const rows: string[][] = [];
  let i = 0;
  while (i < data.length) {
    const row: string[] = [];
    for (;;) {
      if (data[i] !== '"') throw new Error(`field does not start with a quote at ${i}: ${JSON.stringify(data.slice(i, i + 40))}`);
      i++;
      let f = '';
      for (;;) {
        if (i >= data.length) throw new Error('quote never closed');
        if (data[i] === '"') {
          if (data[i + 1] === '"') { f += '"'; i += 2; continue; }
          i++;
          break;
        }
        f += data[i++];
      }
      row.push(f);
      if (data[i] === '\t') { i++; continue; }
      if (data[i] === '\n') { i++; break; }
      throw new Error(`after a closing quote comes neither a tab nor a newline at ${i}: ${JSON.stringify(data.slice(i, i + 20))}`);
    }
    rows.push(row);
  }
  return rows;
}
const decode = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;|&#x27;/g, "'").replace(/&amp;/g, '&');
const plain = (html: string) => decode(html.replace(/<[^>]*>/g, ''));
const titleOf = (front: string) => plain(front.split('<p><b>')[0]);

type Anki = { name: string; text: string; head: string[]; rows: string[][] };
async function exportAnki(page: Page): Promise<Anki> {
  await expect(page.locator('#anki-btn')).toHaveAccessibleName('Download for Anki');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download for Anki', exact: true }).click()]);
  const text = fs.readFileSync((await download.path())!, 'utf8');
  const lines = text.split('\n');
  const head = lines.slice(0, HEADER.length);
  const data = lines.slice(HEADER.length).join('\n');
  return { name: download.suggestedFilename(), text, head, rows: parseRows(data) };
}

// ---- the bank, read from topics/ ----
const bodies = new Map<string, string[]>();
(() => {
  let id: string | null = null;
  for (const f of fs.readdirSync('topics').filter(x => x.endsWith('.md')).sort()) {
    for (const line of fs.readFileSync(path.join('topics', f), 'utf8').split('\n')) {
      if (/^##+ /.test(line)) id = null;
      const m = /^Topic: \S+ \| (?:Core|Standard|Niche) \| id: (q\d+)/.exec(line);
      if (m) { id = m[1]; bodies.set(id, []); } else if (id) bodies.get(id)!.push(line);
    }
  }
})();
const fencedBlocks = (id: string): string[][] => {
  const out: string[][] = []; let cur: string[] | null = null;
  for (const l of bodies.get(id)!) {
    if (l.startsWith('```')) { if (cur) { out.push(cur); cur = null; } else cur = []; } else if (cur) cur.push(l);
  }
  return out;
};
const tidy = (lines: string[]) => { const a = lines.map(l => l.trimEnd()); while (a.length && a[a.length - 1] === '') a.pop(); return a; };

const topicName = (file: string) => file.replace(/^\d+-/, '');
const quoted = topicRows.find(t => t.title.includes('"') && !/[`*_<>&\\[\]]/.test(t.title))!;
const multiLine = (() => {
  for (const t of topicRows) {
    if (t.file === '13-live-coding') continue;
    const b = fencedBlocks(t.id).find(x => tidy(x).length >= 4 && tidy(x).every(l => l.trim() !== ''));
    if (b) return { t, lines: tidy(b) };
  }
  throw new Error('no question with a multi-line code block');
})();
const core = topicRows.find(t => t.file === '01-playwright' && t.tier === 'Core')!;

// ---- own cards: seeded in an order that is not the Learn order (Learn: company name order, "No company" last) ----
const EVIL_Q = 'Say "hi" <b>now</b>';
const cards = {
  u003: card('Loose question?', 'Loose answer', ''),
  u002: card('Zeta question?', 'Zeta answer', 'Zeta'),
  u001: card(EVIL_Q, 'first line\nsecond line', 'Acme'),
  u004: card('<details><textarea>x</textarea></details> <button onclick="x()">go</button>?', 'plain', 'Acme'),
};
const learnOrder = ['u001', 'u004', 'u002', 'u003'];   // Acme (card order kept), Zeta, No company

const bankIds = async (page: Page) => (await bankData(page)).map(q => q.id).filter(i => /^q\d+$/.test(i));   // the page's Q also lists own cards
const rowOf = (a: Anki, guid: string) => a.rows.find(r => r[0] === guid);

test('FM35: the eight header lines are exactly as in the spec, and the file name carries today\'s date', async ({ open }) => {
  const page = await open({ time: NOW });
  const a = await exportAnki(page);
  expect(a.name).toBe(NAME);
  expect(a.head).toEqual(HEADER);
  expect(a.text.startsWith('﻿'), 'no byte order mark').toBe(false);
  expect(a.text.includes('\r'), 'no carriage returns').toBe(false);
  expect(a.text.endsWith('\n'), 'the last row ends with a newline').toBe(true);
  expect(a.rows.length).toBeGreaterThan(0);
});

test('FM35: another day gives another date in the file name', async ({ open }) => {
  const page = await open({ time: new Date(2026, 10, 3, 23, 50) });
  expect((await exportAnki(page)).name).toBe('qa-interview-bank-anki-2026-11-03.txt');
});

test('FM36: one row per bank question, then one per own card in Learn order; GUIDs are qib- plus an existing id and unique', async ({ open }) => {
  const page = await open({ time: NOW, seed: seedWith({ cards }) });
  const ids = await bankIds(page);
  expect(new Set(ids), 'the page and topics/ hold the same questions').toEqual(new Set(topicRows.map(t => t.id)));
  const before = await rawStore(page);
  const a = await exportAnki(page);
  expect(a.rows).toHaveLength(topicRows.length + Object.keys(cards).length);
  const guids = a.rows.map(r => r[0]);
  expect(guids.slice(0, ids.length)).toEqual(ids.map(i => 'qib-' + i));
  expect(guids.slice(ids.length)).toEqual(learnOrder.map(i => 'qib-' + i));
  expect(new Set(guids).size, 'GUIDs are unique').toBe(guids.length);
  expect(await rawStore(page), 'the export leaves saved progress as it was').toBe(before);
});

test('FM36: with no own cards the rows are the bank only, and the same question has the same GUID in a second export', async ({ open }) => {
  const page = await open({ time: NOW });
  const a = await exportAnki(page);
  const b = await exportAnki(page);
  expect(a.rows).toHaveLength(topicRows.length);
  expect(b.rows.map(r => r[0])).toEqual(a.rows.map(r => r[0]));
  for (const g of a.rows.map(r => r[0])) expect(g).toMatch(/^qib-q\d+$/);
});

test('FM37: every row parses to exactly 4 fields, and the file ends right after a row', async ({ open }) => {
  const page = await open({ time: NOW, seed: seedWith({ cards }) });
  const a = await exportAnki(page);
  for (const [i, r] of a.rows.entries()) expect(r, `row ${i}`).toHaveLength(4);
  expect(a.rows.some(r => r[2].includes('\n')), 'control: some Back holds a newline inside its quotes').toBe(true);
  // a naive reader that splits on newlines gets more "rows" than the parser: the quoting is what holds the rows together
  const naive = a.text.split('\n').slice(HEADER.length).filter(Boolean).length;
  expect(naive).toBeGreaterThan(a.rows.length);
});

test('FM37: a bank question whose title has a double quote round-trips with the quote once', async ({ open }) => {
  const page = await open({ time: NOW });
  const a = await exportAnki(page);
  const r = rowOf(a, 'qib-' + quoted.id)!;
  expect(r, quoted.id).toBeTruthy();
  const want = quoted.title.replace(/^### /, '');
  const front = plain(r[1]);
  expect(front, 'the title with its quotes').toContain(want);
  expect(front.includes('""'), 'the quote was not doubled in the parsed field').toBe(false);
  expect(r[1].includes('&quot;'), 'a text quote is written as a plain quote').toBe(false);
  // the quote did not shift the columns: the next field is still the answer and the last the tags
  expect(r[3]).toMatch(/^qa-interview-bank /);
});

test('FM37: a quote in a bank answer is kept once after parsing', async ({ open }) => {
  const page = await open({ time: NOW });
  const a = await exportAnki(page);
  const withQuote = a.rows.filter(r => r[2].includes('"'));
  expect(withQuote.length, 'control: many answers hold a double quote').toBeGreaterThan(10);
  // the parsed Back of a question whose Short answer line holds a quote shows that text once
  const id = topicRows.find(t => bodies.get(t.id)!.some(l => /^\*\*Say:\*\* [^`<>&]*"[^"`<>&]*"/.test(l)));
  if (id) {
    const line = bodies.get(id.id)!.find(l => /^\*\*Say:\*\* /.test(l))!;
    const phrase = /"[^"`<>&*_]{3,40}"/.exec(line)![0];
    const back = plain(rowOf(a, 'qib-' + id.id)![2]);
    expect(back.split(phrase).length - 1, `${id.id}: ${phrase}`).toBeGreaterThanOrEqual(1);
  }
});

test('FM38: an own card with quotes and tags in its text is escaped in Front, and its newline becomes <br> in Back', async ({ open }) => {
  const page = await open({ time: NOW, seed: seedWith({ cards }) });
  const a = await exportAnki(page);
  const r = rowOf(a, 'qib-u001')!;
  expect(r).toBeTruthy();
  expect(r[1]).not.toContain('<b>');
  expect(r[1]).not.toContain('</b>');
  expect(['Say &quot;hi&quot; &lt;b&gt;now&lt;/b&gt;', 'Say "hi" &lt;b&gt;now&lt;/b&gt;']).toContain(r[1]);
  expect(r[2]).toBe('first line<br>second line');
  expect(r[3]).toBe('qa-interview-bank my-card');
  const plainCard = rowOf(a, 'qib-u002')!;
  expect(plainCard.slice(1)).toEqual(['Zeta question?', 'Zeta answer', 'qa-interview-bank my-card']);
});

test('FM39: no row holds a raw button, details or textarea tag, a raw tag with onclick, or the report link', async ({ open }) => {
  const page = await open({ time: NOW, seed: seedWith({ cards }) });
  const a = await exportAnki(page);
  for (const r of a.rows) {
    const t = r.join('\t');
    expect(/<(button|details|textarea)\b/i.test(t), `${r[0]} holds a raw control tag`).toBe(false);
    expect(/<[a-z][^>]*\sonclick=/i.test(t), `${r[0]} holds a tag with onclick`).toBe(false);
    expect(t.includes('Report an error'), `${r[0]} holds the report link`).toBe(false);
  }
  // control: the page itself has the controls the file must not copy
  await page.evaluate(() => (window as unknown as { go: (v: string, a?: string) => void }).go('learn', '01-playwright'));
  expect(await page.locator('#learn button').count()).toBeGreaterThan(0);
  // the own card that spells those tags in its text exports them as text
  const own = rowOf(a, 'qib-u004')!;
  expect(own[1]).toContain('&lt;details&gt;');
  expect(own[1], 'escaped code with onclick is allowed and stays escaped').toContain('&lt;button onclick=');
});

test('FM40: a question with a multi-line code block keeps its line breaks inside <pre><code>', async ({ open }) => {
  const page = await open({ time: NOW });
  const a = await exportAnki(page);
  const r = rowOf(a, 'qib-' + multiLine.t.id)!;
  expect(r, multiLine.t.id).toBeTruthy();
  const pres = [...r[2].matchAll(/<pre><code[^>]*>([\s\S]*?)<\/code><\/pre>/g)].map(m => m[1]);
  expect(pres.length, 'the Back holds <pre><code> blocks').toBeGreaterThan(0);
  const got = pres.map(p => tidy(plain(p).split('\n')));
  expect(got, `a block equals the source block of ${multiLine.t.id}`).toContainEqual(multiLine.lines);
  for (const p of pres) expect(p.includes('<br'), 'no <br> inside a code block').toBe(false);
  // the block really spans lines in the file, inside one quoted field
  expect(r[2].split('\n').length).toBeGreaterThanOrEqual(multiLine.lines.length);
});

test('FM41: tags are qa-interview-bank, topic name, tier in lower case, slug; the Core Playwright question has its own', async ({ open }) => {
  const page = await open({ time: NOW });
  const a = await exportAnki(page);
  expect(core, 'a Core question in 01-playwright').toBeTruthy();
  expect(rowOf(a, 'qib-' + core.id)![3]).toBe(`qa-interview-bank playwright core ${core.slug}`);
  for (const t of topicRows) expect(rowOf(a, 'qib-' + t.id)![3], t.id).toBe(`qa-interview-bank ${topicName(t.file)} ${t.tier.toLowerCase()} ${t.slug}`);
});

test('FM42: with storage blocked the download still works, the file is complete and the page has no error', async ({ open }) => {
  const page = await open({ blockRead: true });
  const a = await exportAnki(page);
  expect(a.name).toMatch(/^qa-interview-bank-anki-\d{4}-\d\d-\d\d\.txt$/);
  expect(a.head).toEqual(HEADER);
  expect(a.rows).toHaveLength(topicRows.length);
  expect(rowOf(a, 'qib-' + core.id)![3]).toBe(`qa-interview-bank playwright core ${core.slug}`);
});

test('FM42: with every write refused the download still works and progress is not written', async ({ open }) => {
  const page = await open({ time: NOW, fullStorage: true, seed: { [KEY]: progress({ notes: { q0001: 'n' } }) } });
  await page.evaluate(() => { (window as unknown as { __full: boolean }).__full = true; });
  const before = await rawStore(page);
  const a = await exportAnki(page);
  expect(a.name).toBe(NAME);
  expect(a.rows).toHaveLength(topicRows.length);
  expect(await rawStore(page)).toBe(before);
});

// FM117 (docs/phase10-spec.md): a note id (GUID) of a released Anki file names the same question today, so an import updates it.
// The released files are parsed with the same parser as today's file. The reviewed retitles change only the title in Front.
const RETITLED: Record<string, string> = JSON.parse(fs.readFileSync('tests/retitled.json', 'utf8')).titles;
for (const version of ['v0.4.0', 'v0.7.0']) {
  test(`FM117: every GUID of the Anki file of ${version} is in today's file with the same question title in Front`, async ({ open }) => {
    const text = gunzipSync(fs.readFileSync(`tests/fixtures/stable/anki-${version}.txt.gz`)).toString('utf8');
    const lines = text.split('\n');
    expect(lines.slice(0, HEADER.length), `control: the released file of ${version} has the same header`).toEqual(HEADER);
    const old = parseRows(lines.slice(HEADER.length).join('\n'));
    expect(old.length, `control: ${version} holds the whole bank`).toBeGreaterThan(1000);
    // The released file also holds the own card u001 (the fixture progress had one), so today's page gets the same saved progress.
    const stored = JSON.parse(fs.readFileSync(`tests/fixtures/stable/storage-${version}.json`, 'utf8'))['qa-bank'] as string;
    expect(old.map(r => r[0]), 'control: the own card is in the released file').toContain('qib-u001');
    const page = await open({ time: NOW, seed: { [KEY]: stored } });
    const now = await exportAnki(page);
    const byGuid = new Map(now.rows.map(r => [r[0], r]));
    expect(byGuid.size, 'today GUIDs are unique').toBe(now.rows.length);
    let retitled = 0;
    for (const r of old) {
      const today = byGuid.get(r[0]);
      expect(today, `${version}: GUID ${r[0]} is not in today's file`).toBeTruthy();
      // The title part of Front (docs/phase10-spec.md, FM117 rule 2): Front may add a Starter or What you receive part after it.
      const was = titleOf(r[1]), now = titleOf(today![1]), newTitle = /^qib-q\d{4}$/.test(r[0]) ? RETITLED[r[0].slice(4)] : undefined;
      if (newTitle !== undefined && !was.startsWith(newTitle)) {
        retitled++;
        expect(now.startsWith(newTitle), `${version}: ${r[0]} does not carry its reviewed new title`).toBe(true);
      } else expect(now, `${version}: ${r[0]} is another question today`).toBe(was);
    }
    if (version === 'v0.4.0') expect(retitled, 'control: the retitle table was used').toBeGreaterThanOrEqual(2);
    // today's file may hold more rows (questions added since); the released rows are a subset of it
    expect(now.rows.length).toBeGreaterThanOrEqual(old.length);
  });
}


// ---------------------------------------------------------------- Phase 11, FM124: the Anki file does not change (docs/phase11-spec.md, sections 1 and 5). Written from the spec only.
const VER = { date: '2026-11-30', tools: [{ name: 'Playwright', version: '1.65.1' }, { name: 'TypeScript', version: '7.0.2' }] };
const setVerified = (page: Page, v: typeof VER | null) => page.evaluate(vv => { for (const q of (0, eval)('Q')) q.verified = vv; }, v);
// What the page adds for a verified question or a ts block, in any card field.
const NEW_TEXT = /Verified:? ?\d{4}-\d\d-\d\d|Checked (with|on) |typescriptlang\.org\/play|Open in TypeScript Playground|play-link|class="verified|checked-with/;

test('FM124.1 the file has no Verified line, no Checked with text and no Playground link, while the page itself has them', async ({ open }) => {
  const page = await open({ time: NOW });
  await setVerified(page, VER);
  const a = await exportAnki(page);
  const hits = a.rows.filter(r => NEW_TEXT.test(r.join('\t'))).map(r => r[0]);
  expect(hits, 'rows with text the page adds from the Verified line or for ts blocks').toEqual([]);
  expect(NEW_TEXT.test(a.text), 'nor in the header or anywhere else in the file').toBe(false);
  // control: the same page does draw both on screen, so the file is clean because the export drops them, not because nothing was planted
  const bank = await bankData(page);
  const q = bank.find(x => /^q\d{4}$/.test(x.id) && fencedBlocks(x.id).length > 0 && bodies.get(x.id)!.some(l => l.startsWith('```ts')))!;
  await page.evaluate(([f, id]) => { const w = window as unknown as { go: (v: string, a?: string) => void; pick: (i: number) => void }; w.go('learn', f); w.pick((0, eval)('Q').findIndex((x: { id: string }) => x.id === id)); }, [q.file, q.id] as const);
  await expect(page.locator('#learn a.play-link').first()).toBeAttached();  // it may sit in the closed Full explanation fold
  await expect(page.locator('#learn .verified')).toHaveCount(1);
});

test('FM124.1 the rows and GUIDs are the same with the Verified field planted, and no Back carries a fence or a play class', async ({ open }) => {
  const page = await open({ time: NOW });
  const before = await exportAnki(page);
  await setVerified(page, VER);
  const after = await exportAnki(page);
  expect(after.rows.map(r => r[0])).toEqual(before.rows.map(r => r[0]));
  expect(after.rows.filter(r => /```|class="[^"]*\bplay/.test(r[2])).map(r => r[0]), 'no fence or Playground class in a Back').toEqual([]);
});

test('FM124.2 the card of a verified question is the card it was without the line: Front, Back and tags, for every question', async ({ open }) => {
  const page = await open({ time: NOW, seed: seedWith({ cards }) });
  await setVerified(page, null);
  const without = await exportAnki(page);
  await setVerified(page, VER);
  const withLine = await exportAnki(page);
  expect(withLine.rows).toHaveLength(without.rows.length);
  const was = new Map(without.rows.map(r => [r[0], r]));
  const changed = withLine.rows.filter(r => JSON.stringify(r) !== JSON.stringify(was.get(r[0]))).map(r => r[0]);
  expect(changed, 'cards that differ once the Verified field is set').toEqual([]);
  expect(withLine.text).toBe(without.text);
  // and a question with a real Run block and a ts block keeps its code in the Back, so the comparison covers code cards
  const withCode = withLine.rows.filter(r => /<pre><code/.test(r[2])).length;
  expect(withCode, 'control: many cards hold code').toBeGreaterThan(50);
});
