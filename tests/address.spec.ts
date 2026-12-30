// Phase 6, section 1 rule 8: the address follows the view (docs/phase6-spec.md). User, 2026-11-28: the logo left #q1030 behind.
import { test, expect, PAGE_URL, load, goTo, currentId } from './fixtures';
import type { Page } from '@playwright/test';
import fs from 'node:fs';
import { gunzipSync } from 'node:zlib';

const hash = (p: Page) => p.evaluate(() => location.hash);
const heading = (p: Page) => p.locator('#reader .article h2');

test('opened at #q1030, the logo goes home and the address loses #q1030', async ({ page }) => {
  await load(page, PAGE_URL + '#q1030');
  await expect(heading(page)).toContainText('never placed an order');
  await page.getByRole('button', { name: 'QA Interview Bank', exact: true }).click();
  await expect(page.locator('#home')).toBeVisible();
  expect(await hash(page)).toBe('');
  expect(page.url()).not.toContain('#');
});

test('in Learn the address names the question shown, after a list pick and after Next; Back does not step through questions', async ({ page }) => {
  await load(page);
  const start = await page.evaluate(() => history.length);
  await page.locator('.topic').first().click();
  const link = page.locator('#side .qlink').nth(3);
  await link.click();
  const id = await currentId(page);
  expect(await hash(page)).toBe('#' + id);
  await page.getByRole('button', { name: 'Next →', exact: true }).click();
  const next = await currentId(page);
  expect(next).not.toBe(id);
  expect(await hash(page)).toBe('#' + next);
  expect(await page.evaluate(() => history.length)).toBe(start);
});

test('reloading Learn opens the same question again', async ({ page }) => {
  await load(page);
  await page.locator('.topic').nth(2).click();
  await page.locator('#side .qlink').nth(5).click();
  const title = await heading(page).innerText();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-ready', '1');
  await expect(heading(page)).toHaveText(title);
});

test('the locator drill shows #locators; Quiz, Review and Home show no #', async ({ page }) => {
  await load(page);
  await goTo(page, 'learn', '01-playwright');
  await page.getByRole('button', { name: 'Locator drill', exact: true }).click();
  expect(await hash(page)).toBe('#locators');
  for (const tab of ['#tab-quiz', '#tab-review', '#tab-learn']) {
    await page.locator(tab).click();
    expect(await hash(page), tab).toBe('');
  }
});

// FM111 (docs/phase10-spec.md): a fresh load of #qNNNN opens that question by its id, not by its position in the page.
// Titles come from the released v0.7.0 questions.json; a title changed since then is read from tests/retitled.json.
type Released = { id: string; title: string; file: string };
const released: Released[] = JSON.parse(gunzipSync(fs.readFileSync('tests/fixtures/stable/questions-v0.7.0.json.gz')).toString('utf8')).questions;
const firstOfFile = [...new Map(released.map(q => [q.file, q.id] as const).reverse()).values()];
const addressed = [...new Set(['q0001', 'q1057', 'q0176', ...firstOfFile.sort()])];
const RETITLED: Record<string, string> = JSON.parse(fs.readFileSync('tests/retitled.json', 'utf8')).titles;
const asShown = (t: string) => t.replace(/[`*_]/g, '').replace(/\s+/g, ' ').trim();

test('FM111: control: the list holds q0001, q1057, q0176 and the first id of each of the 12 topic files', () => {
  expect(firstOfFile).toHaveLength(12);
  expect(addressed).toHaveLength(14);
  expect(addressed).toContain('q0173');
  expect(addressed).toContain('q1013');
});

for (const id of addressed) {
  test(`FM111: a fresh load at #${id} shows that question in Learn`, async ({ page }) => {
    const q = released.find(r => r.id === id)!;
    await load(page, PAGE_URL + '#' + id);
    await expect(page.locator('#learn')).toBeVisible();
    const title = RETITLED[id] ?? q.title;
    await expect(heading(page), `${id} ${title}`).toHaveText(asShown(title));
    expect(await hash(page)).toBe('#' + id);
  });
}
