// Downloads the file from Download for Anki on the built page (dist/index.html, file://) and writes it to argv[2].
// CI feeds it to tools/anki_import_check.py (docs/phase8-spec.md, "Anki import check").
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import { pathToFileURL } from 'node:url';
const { chromium } = createRequire(path.join(process.cwd(), 'package.json'))('@playwright/test');
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.goto(pathToFileURL(path.resolve('dist/index.html')).href);
  await page.waitForFunction(() => document.documentElement.dataset.ready === '1');
  const [d] = await Promise.all([page.waitForEvent('download'), page.click('#anki-btn')]);
  fs.writeFileSync(process.argv[2], fs.readFileSync(await d.path()));
  console.log(d.suggestedFilename());
} finally { await browser.close(); }
