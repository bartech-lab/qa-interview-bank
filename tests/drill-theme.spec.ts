// Phase 6, section 1 rule 9: in the dark theme the drill's frozen page is dark too (docs/phase6-spec.md).
// User, 2026-11-28: the README GIF showed a light practice page inside the dark app.
import { test, expect, goTo } from './fixtures';
import type { Page } from '@playwright/test';

const INV = 'invert(1) hue-rotate(180deg)';
const frame = (p: Page) => p.frameLocator('#loc-frame');
const rootFilter = (p: Page) => frame(p).locator('html').evaluate(e => getComputedStyle(e).filter);
const imgFilter = (p: Page) => frame(p).locator('img').first().evaluate(e => getComputedStyle(e).filter);
const setTheme = (p: Page, t: 'dark' | 'light' | 'auto') => p.evaluate(t => {
  if (t === 'auto') localStorage.removeItem('qa-bank-theme'); else localStorage.setItem('qa-bank-theme', t);
  showTheme();
}, t);
async function openDrill(p: Page, id: string) {
  await goTo(p, 'learn', '01-playwright');
  await p.locator('#drill-open').click();
  await p.locator('#loc-page').selectOption(id);
  await expect(frame(p).locator('body *').first()).toBeAttached();
}

test('dark theme: the frozen page is inverted with hues kept and its images inverted back; switching to light undoes both at once', async ({ bank }) => {
  await setTheme(bank, 'dark');
  await openDrill(bank, 'gallery');
  await expect.poll(() => rootFilter(bank)).toBe(INV);
  expect(await imgFilter(bank)).toBe(INV);
  await setTheme(bank, 'light');
  await expect.poll(() => rootFilter(bank)).toBe('none');
  expect(await imgFilter(bank)).toBe('none');
});

test('Auto on a dark system: the frozen page is dark; Auto on a light system: it is not', async ({ bank }) => {
  await setTheme(bank, 'auto');
  await bank.emulateMedia({ colorScheme: 'dark' });
  await openDrill(bank, 'billing-details');
  await expect.poll(() => rootFilter(bank)).toBe(INV);
  await bank.emulateMedia({ colorScheme: 'light' });
  await expect.poll(() => rootFilter(bank)).toBe('none');
});

test('dark theme: locators match exactly as in light', async ({ bank }) => {
  await setTheme(bank, 'dark');
  await openDrill(bank, 'billing-details');
  await bank.locator('#loc-input').fill("getByLabel('Email')");
  await expect(frame(bank).locator('[data-qa-match]')).toHaveCount(2);
  await bank.locator('#loc-input').fill("getByLabel('Email', { exact: true })");
  await expect(frame(bank).locator('[data-qa-match]')).toHaveCount(1);
});
