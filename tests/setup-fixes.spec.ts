// Setup page fixes (docs/phase8-spec.md, "Setup page fixes", FM51 to FM54) and a guard against ad-blocker hiding rules.
import type { Page } from '@playwright/test';
import { test, expect } from './fixtures';
import { openSetup, setupRoot, startBtn, sizeBtn } from './phase6-helpers';

const allChip = (p: Page) => p.getByRole('button', { name: 'All topics', exact: true });
const topicChips = (p: Page) => p.locator('#topic-all ~ .chip');  // the chips beside All topics, in its group
const count = async (p: Page) => { await sizeBtn(p, 'All').click(); return Number(/(\d+)/.exec((await startBtn(p).textContent())!)![1]); };
const lum = (rgb: number[]) => { const l = (v: number) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }; return 0.2126 * l(rgb[0]) + 0.7152 * l(rgb[1]) + 0.0722 * l(rgb[2]); };
const ratio = (a: number[], b: number[]) => { const [h, l] = [lum(a), lum(b)].sort((x, y) => y - x); return (h + 0.05) / (l + 0.05); };
const rgbOf = (s: string) => (s.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);

test('FM51: All topics is pressed while no topic is picked, and picking every topic goes back to All topics', async ({ bank }) => {
  await openSetup(bank);
  await expect(allChip(bank)).toHaveText('All topics');
  await expect(allChip(bank)).toHaveAttribute('aria-pressed', 'true');
  await expect(setupRoot(bank)).not.toContainText('None selected means all');
  const all = await count(bank);
  await setupRoot(bank).getByRole('button', { name: 'Playwright', exact: true }).click();
  await expect(allChip(bank)).toHaveAttribute('aria-pressed', 'false');
  const one = await count(bank);
  expect(one).toBeLessThan(all);
  await allChip(bank).click();
  await expect(allChip(bank)).toHaveAttribute('aria-pressed', 'true');
  await expect(setupRoot(bank).getByRole('button', { name: 'Playwright', exact: true })).toHaveAttribute('aria-pressed', 'false');
  expect(await count(bank)).toBe(all);
  const n = await topicChips(bank).count();
  expect(n).toBe(12);
  for (let i = 0; i < n - 1; i++) await topicChips(bank).nth(i).click();
  await expect(allChip(bank)).toHaveAttribute('aria-pressed', 'false');
  await topicChips(bank).nth(n - 1).click();                                    // the last pick covers every chip: back to All topics
  await expect(allChip(bank)).toHaveAttribute('aria-pressed', 'true');
  await expect(topicChips(bank).and(bank.locator('[aria-pressed="true"]'))).toHaveCount(0);
  expect(await count(bank)).toBe(all);
});

// Ad blockers hide elements by id and class (EasyList: "###ad-text", "##.ad-banner", ...). Checked in every view a learner reaches.
const RISKY = /^(ad|ads|adv|advert\w*)$|^ad[-_]|^ads[-_]|advert|sponsor|banner|promo/i;
async function riskyNames(page: Page) {
  return page.evaluate(re => { const rx = new RegExp(re, 'i'), out: string[] = [];
    for (const e of document.querySelectorAll('*')) {
      if (e.id && rx.test(e.id)) out.push('#' + e.id);
      for (const c of e.classList) if (rx.test(c)) out.push('.' + c);
    }
    return [...new Set(out)]; }, RISKY.source);
}
test('FM52: no id or class an ad blocker hides, in any Topics source or view', async ({ bank }) => {
  const found = new Set<string>();
  const note = async () => (await riskyNames(bank)).forEach(n => found.add(n));
  await note();
  await openSetup(bank);
  for (const src of ['#src-list', '#src-role', '#src-job']) { await bank.locator(src).click(); await note(); }
  await bank.getByRole('textbox', { name: 'Paste a job ad', exact: true }).fill('Playwright and TypeScript, SQL, Docker, REST API testing, CI/CD with GitHub Actions.');
  await bank.getByRole('button', { name: 'Find topics', exact: true }).click();
  await expect(bank.locator('#job-result .job-topic').first()).toBeVisible();
  await note();
  for (const tab of ['#tab-review', '#tab-learn']) { await bank.locator(tab).click(); await note(); }
  await bank.locator('.topic').first().click(); await note();
  expect([...found]).toEqual([]);
});

for (const theme of ['light', 'dark'] as const) {
  test(`FM53: the paste box is visible, at least 100 px tall, and its border reaches 3:1 in ${theme}`, async ({ open }) => {
    const page = await open({ seed: { 'qa-bank-theme': theme } });
    await openSetup(page);
    await page.getByRole('button', { name: 'Job ad', exact: true }).click();
    const box = page.getByRole('textbox', { name: 'Paste a job ad', exact: true });
    await expect(box).toBeVisible();
    await expect(box).toHaveAttribute('placeholder', 'Paste the job ad text here');
    expect((await box.boundingBox())!.height).toBeGreaterThanOrEqual(100);
    const { border, card } = await box.evaluate(el => {
      let n: Element | null = el.parentElement, bg = 'rgb(255, 255, 255)';
      for (; n; n = n.parentElement) { const c = getComputedStyle(n).backgroundColor; if (!/rgba\(.*, 0\)$|transparent/.test(c)) { bg = c; break; } }
      return { border: getComputedStyle(el).borderTopColor, card: bg };
    });
    expect(ratio(rgbOf(border), rgbOf(card))).toBeGreaterThanOrEqual(3);
  });
}

test('FM54: Find topics with an empty box asks for an ad and matches nothing; with an ad it matches', async ({ bank }) => {
  await openSetup(bank);
  await bank.getByRole('button', { name: 'Job ad', exact: true }).click();
  await bank.getByRole('textbox', { name: 'Paste a job ad', exact: true }).fill('   ');
  await bank.getByRole('button', { name: 'Find topics', exact: true }).click();
  await expect(bank.locator('#job-result [role="alert"]')).toHaveText('Paste a job ad into the box first.');
  await expect(bank.locator('#job-result .job-topic')).toHaveCount(0);
  await expect(bank.locator('#job-result')).not.toContainText('No topic matched');
  await bank.getByRole('textbox', { name: 'Paste a job ad', exact: true }).fill('We test with Playwright and write SQL queries.');
  await bank.getByRole('button', { name: 'Find topics', exact: true }).click();
  await expect(bank.locator('#job-result .job-topic').first()).toBeVisible();
  await expect(bank.locator('#job-result [role="alert"]')).toHaveCount(0);
});
