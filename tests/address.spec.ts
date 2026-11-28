// Phase 6, section 1 rule 8: the address follows the view (docs/phase6-spec.md). User, 2026-11-28: the logo left #q1030 behind.
import { test, expect, PAGE_URL, load, goTo } from './fixtures';
import type { Page } from '@playwright/test';

const hash = (p: Page) => p.evaluate(() => location.hash);
const heading = (p: Page) => p.locator('#reader .article h2');

test('opened at #q1030, the logo goes home and the address loses #q1030', async ({ page }) => {
  await load(page, PAGE_URL + '#q1030');
  await expect(heading(page)).toContainText('never placed an order');
  await page.locator('header .logo').click();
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
  const id = await page.evaluate(() => Q[current].id);
  expect(await hash(page)).toBe('#' + id);
  await page.locator('.navrow .btn.primary').click();
  const next = await page.evaluate(() => Q[current].id);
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
  await page.locator('#drill-open').click();
  expect(await hash(page)).toBe('#locators');
  for (const tab of ['#tab-quiz', '#tab-review', '#tab-learn']) {
    await page.locator(tab).click();
    expect(await hash(page), tab).toBe('');
  }
});
