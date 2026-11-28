// The "?" next to the tiers explains Core, Standard and Niche on hover or keyboard focus. A mouse click must not pin it open
// (user, 2026-11-29): after a click, moving the pointer away hides it.
import { test, expect } from './fixtures';

const tip = (p: import('@playwright/test').Page) => p.locator('.toc-note .info .tip');

test('info tip: hover shows it; a click does not keep it open once the pointer leaves', async ({ bank }) => {
  const info = bank.locator('.toc-note .info');
  await expect(tip(bank)).toBeHidden();
  await info.hover();
  await expect(tip(bank)).toBeVisible();
  await info.click();
  await bank.mouse.move(5, 5);
  await expect(tip(bank)).toBeHidden();
});

test('info tip: keyboard focus shows it, and moving focus on hides it', async ({ bank }) => {
  await bank.locator('.toc-note .info').focus();
  await bank.keyboard.press('Shift+Tab');
  await bank.keyboard.press('Tab');                                    // focus reached by keyboard, as a keyboard user does
  await expect(bank.locator('.toc-note .info')).toBeFocused();
  await expect(tip(bank)).toBeVisible();
  await bank.keyboard.press('Tab');
  await expect(tip(bank)).toBeHidden();
});
