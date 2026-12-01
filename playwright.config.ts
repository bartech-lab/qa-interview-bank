import { defineConfig, devices } from '@playwright/test';

const desktop = { viewport: { width: 1280, height: 800 } };
const mobile = { viewport: { width: 390, height: 844 }, hasTouch: true };
// Phone-size projects run the original page tests and the layout tests tagged @narrow; the rest do not depend on screen size.
const narrowOnly = { grep: /page\.spec|@narrow/ };
// Playwright's Firefox loosens file:// rules; restore stock Firefox behaviour (docs/feasibility.md).
const stockFirefox = { launchOptions: { firefoxUserPrefs: { 'security.fileuri.strict_origin_policy': true, 'privacy.file_unique_origin': true } } };

// Desktop Safari draws at deviceScaleFactor 2; at 1, CI wall time fell 37 s on average (WebKit side by side with 2, runs
// 46270374912, 46271014379, 46271748236). No test reads devicePixelRatio or compares screenshots.
const webkitDsf = { deviceScaleFactor: 1 };

export default defineConfig({
  testDir: 'tests',
  fullyParallel: true,
  // CI: 2 workers already fill a 4-vCPU runner: at 4 each WebKit test took 4.4 s instead of 2.6 s (runs 46260498873, 46248933281),
  // so speed comes from shard jobs in ci.yml, and 4 workers only added timeouts (run 46261559749).
  workers: process.env.CI ? 2 : 6,
  forbidOnly: !!process.env.CI,
  // CI records a trace only when a failed test runs again: 66 s less wall time on average, all green in 5 side-by-side runs
  // (46281353287 to 46283996146). A flaky pass still fails CI, and a failure still gets its trace from the retry.
  retries: process.env.CI ? 1 : 0,
  failOnFlakyTests: !!process.env.CI,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { locale: 'en-GB', trace: process.env.CI ? 'on-first-retry' : 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [
    { name: 'chromium-desktop', use: { ...devices['Desktop Chrome'], ...desktop } },
    { name: 'chromium-mobile', ...narrowOnly, use: { ...devices['Desktop Chrome'], ...mobile } },
    { name: 'firefox-desktop', use: { ...devices['Desktop Firefox'], ...desktop, ...stockFirefox } },
    { name: 'firefox-mobile', ...narrowOnly, use: { ...devices['Desktop Firefox'], viewport: mobile.viewport, ...stockFirefox } },
    { name: 'webkit-desktop', use: { ...devices['Desktop Safari'], ...desktop, ...webkitDsf } },
    { name: 'webkit-mobile', ...narrowOnly, use: { ...devices['Desktop Safari'], ...mobile, ...webkitDsf } },
  ],
});
