// Makes the fixture files of docs/phase10-spec.md from released copies of the page, never from today's code.
// Usage: node tools/stability_fixtures.mjs <releases-dir>
// <releases-dir>/<tag>/qa-interview-bank.zip and questions.json are the assets of each GitHub release
// (gh release download <tag> -D <releases-dir>/<tag>), with the zip unpacked into <releases-dir>/<tag>/unz.
// Writes tests/fixtures/stable/. The clock is fixed at DAY 10:00 local time so the files do not depend on the day they are made.
import { chromium } from '@playwright/test';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const TAGS = ['v0.4.0', 'v0.5.0', 'v0.6.0', 'v0.7.0'];
const DAY = '2026-11-30';
const OUT = path.resolve('tests/fixtures/stable');
const SITE = 'https://bartech-lab.github.io/qa-interview-bank/';
const rel = process.argv[2];
if (!rel) { console.error('usage: node tools/stability_fixtures.mjs <releases-dir>'); process.exit(2); }

// Every key the release knows holds a value, so each one can be checked for its meaning later. v0.4.0 has no days.
function progress(tag) {
  const p = {
    v: 2, known: { q0001: 1, q0005: 1 }, shaky: { q0002: 1 }, missed: { q0003: 1, q0004: 1 }, notes: { q0006: 'My note on q0006' },
    code: { q1013: '// my saved code for q1013\n' }, srs: { q0001: { box: 2, last: '2026-11-20', due: '2026-11-29' }, q0005: { box: 1, last: DAY, due: '2026-12-03' } },
    exam: '2026-12-24', backup: '2026-11-01', mix: { day: DAY, ids: ['q0010', 'q0011', 'q0012', 'q0013', 'q0014'] }, mixSize: 20,
    locators: { 'signup-1': 1 }, locPage: 'billing-details',
    cards: { u001: { q: 'My own card question', a: 'My own card answer', company: 'Acme', created: '2026-11-25' } }, companies: { Acme: 'Acme note' },
    sure: { q0003: 1 }, fails: { q0004: 3 }, plan: { len: 30, start: '2026-11-25', base: 2 }, days: { '2026-11-29': 4, [DAY]: 2 },
  };
  if (tag === 'v0.4.0') delete p.days;
  return p;
}

const ready = page => page.waitForFunction(() => document.documentElement.dataset.ready === '1' || !document.getElementById('pack-data'));
async function download(page, button) {
  const [d] = await Promise.all([page.waitForEvent('download'), page.click(button)]);
  return readFileSync(await d.path(), 'utf8');
}

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
const sources = [];
for (const tag of TAGS) {
  const dir = path.join(rel, tag), html = path.join(dir, 'unz', 'qa-interview-bank', 'index.html');
  const sha = f => createHash('sha256').update(readFileSync(f)).digest('hex');
  sources.push(`${tag}  qa-interview-bank.zip sha256 ${sha(path.join(dir, 'qa-interview-bank.zip'))}  questions.json sha256 ${sha(path.join(dir, 'questions.json'))}`);
  const context = await browser.newContext({ acceptDownloads: true });
  const page = await context.newPage();
  await page.clock.install({ time: new Date(`${DAY}T10:00:00`) });
  const url = pathToFileURL(html).href;
  await page.goto(url); await ready(page);
  await page.evaluate(p => { localStorage.clear(); localStorage.setItem('qa-bank', JSON.stringify(p)); }, progress(tag));
  await page.reload(); await ready(page);
  await page.click('#theme-btn');  // the release writes its own theme value
  // The release's Export writes the store (backup becomes DAY) and gives the file.
  writeFileSync(path.join(OUT, `export-${tag}.json`), await download(page, '#export-btn'));
  const storage = await page.evaluate(() => Object.fromEntries(Object.keys(localStorage).sort().map(k => [k, localStorage.getItem(k)])));
  writeFileSync(path.join(OUT, `storage-${tag}.json`), JSON.stringify(storage, null, 1) + '\n');
  if (tag === 'v0.4.0' || tag === 'v0.7.0') writeFileSync(path.join(OUT, `anki-${tag}.txt.gz`), gzipSync(await download(page, '#anki-btn'), { level: 9 }));
  if (tag === 'v0.6.0') {
    await page.fill('#gsearch', 'flaky');
    await page.click('#gsearch-share');
    const link = await page.locator('#share-link').inputValue();
    await page.goto('about:blank');
    await page.goto(url + link.slice(SITE.length)); await ready(page);
    const ids = await page.locator('#shared .rq-row[data-id]').evaluateAll(els => els.map(e => e.getAttribute('data-id')));
    writeFileSync(path.join(OUT, 'set-v0.6.0.json'), JSON.stringify({ query: 'flaky', link, ids }, null, 1) + '\n');
  }
  await context.close();
}
await browser.close();
// questions.json: v0.5.0 to v0.7.0 are the same file (same hash in SOURCES.txt), so v0.4.0 and v0.7.0 are kept.
for (const tag of ['v0.4.0', 'v0.7.0']) writeFileSync(path.join(OUT, `questions-${tag}.json.gz`), gzipSync(readFileSync(path.join(rel, tag, 'questions.json')), { level: 9 }));
writeFileSync(path.join(OUT, 'SOURCES.txt'), `Made by tools/stability_fixtures.mjs from the GitHub release assets, clock at ${DAY} 10:00 local time.\n${sources.join('\n')}\n`);
console.log('wrote', OUT);
