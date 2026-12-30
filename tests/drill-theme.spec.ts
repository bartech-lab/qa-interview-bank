// Phase 6, section 1 rule 9: the drill's frozen page uses the app's colours in both themes (docs/phase6-spec.md).
// User, 2026-11-28: the practice page was light inside the dark app, then pure black with an inverted palette.
import { test, expect, goTo, reload } from './fixtures';
import type { Page } from '@playwright/test';

const frame = (p: Page) => p.frameLocator('#loc-frame');
const appVar = (p: Page, name: string) => p.evaluate(n => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), name);
const asRgb = (p: Page, colour: string) => p.evaluate(c => { const d = document.createElement('div'); d.style.color = c; document.body.append(d); const v = getComputedStyle(d).color; d.remove(); return v; }, colour);
const frameBg = (p: Page) => frame(p).locator('body').evaluate(e => getComputedStyle(e).backgroundColor);
const frameText = (p: Page) => frame(p).locator('body').evaluate(e => getComputedStyle(e).color);
const submitColours = (p: Page) => frame(p).locator('button[type="submit"]').first().evaluate(e => [getComputedStyle(e).backgroundColor, getComputedStyle(e).color]);
async function openDrill(p: Page, id: string) {
  await goTo(p, 'learn', '01-playwright');
  await p.getByRole('button', { name: 'Locator drill', exact: true }).click();
  await p.getByRole('combobox', { name: 'Frozen page', exact: true }).selectOption(id);
  // Wait for the chosen page itself: any element would also match the page shown before the pick (WebKit, run 46271014379).
  await expect(frame(p).locator('h1')).toHaveText((await p.locator('#loc-page option:checked').textContent())!);
}
// The frame's background, text and submit button carry the app's --bg, --fg, --acc and --on-acc of the theme shown.
async function expectAppColours(p: Page) {
  const [bg, fg, acc, onAcc] = await Promise.all(['--bg', '--fg', '--acc', '--on-acc'].map(async n => asRgb(p, await appVar(p, n))));
  await expect.poll(() => frameBg(p)).toBe(bg);
  expect(await frameText(p)).toBe(fg);
  expect(await submitColours(p)).toEqual([acc, onAcc]);
}

for (const t of ['dark', 'light'] as const) {
  test(`${t} theme: the frozen page uses the app's background, text and accent colours`, async ({ bank }) => {
    await bank.locator('#theme-btn').evaluate((b, want) => { if (document.documentElement.dataset.theme !== want) (b as HTMLButtonElement).click(); }, t);
    await expect(bank.locator('html')).toHaveAttribute('data-theme', t);
    await openDrill(bank, 'billing-details');
    await expectAppColours(bank);
  });
}

test('switching the theme with the drill open recolours the frozen page at once', async ({ bank }) => {
  await openDrill(bank, 'signup');
  const before = await frameBg(bank);
  await bank.locator('#theme-btn').click();
  await expect.poll(() => frameBg(bank)).not.toBe(before);
  await expectAppColours(bank);
});

test('no saved choice on a dark system: the frozen page is dark', async ({ bank }) => {
  await bank.emulateMedia({ colorScheme: 'dark' });
  await reload(bank);
  await openDrill(bank, 'billing-details');
  await expect.poll(() => frameBg(bank)).toBe('rgb(18, 22, 28)');
});

test('dark theme: locators match exactly as in light', async ({ bank }) => {
  await bank.locator('#theme-btn').evaluate(b => { if (document.documentElement.dataset.theme !== 'dark') (b as HTMLButtonElement).click(); });
  await openDrill(bank, 'billing-details');
  await bank.getByRole('textbox', { name: 'Locator', exact: true }).fill("getByLabel('Email')");
  await expect(frame(bank).locator('[data-qa-match]')).toHaveCount(2);
  await bank.getByRole('textbox', { name: 'Locator', exact: true }).fill("getByLabel('Email', { exact: true })");
  await expect(frame(bank).locator('[data-qa-match]')).toHaveCount(1);
});

// The highlight tints over an element's own background instead of replacing it, so matched text stays readable.
test('a matched element keeps its own background and text colour under the highlight', async ({ bank }) => {
  await openDrill(bank, 'signup');
  const button = frame(bank).getByRole('button', { name: 'Create account', exact: true });
  const before = await button.evaluate(e => [getComputedStyle(e).backgroundColor, getComputedStyle(e).color]);
  await bank.getByRole('textbox', { name: 'Locator', exact: true }).fill("getByRole('button', { name: 'Create account' })");
  await expect(button).toHaveAttribute('data-qa-match', /.*/);
  expect(await button.evaluate(e => [getComputedStyle(e).backgroundColor, getComputedStyle(e).color])).toEqual(before);
});
