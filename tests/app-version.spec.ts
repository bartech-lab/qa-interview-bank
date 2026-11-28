// The footer names the app version, linked to its release notes (user, 2026-11-29). Expected text is computed from git here.
import { execFileSync } from 'node:child_process';
import { test, expect } from './fixtures';

const REPO = 'https://github.com/bartech-lab/qa-interview-bank';
const described = (() => { try { return execFileSync('git', ['describe', '--tags', '--match', 'v[0-9]*'], { encoding: 'utf8' }).trim(); } catch { return ''; } })();
const m = /^(v\d+\.\d+\.\d+)(?:-(\d+)-g[0-9a-f]+)?$/.exec(described);

test('footer: #app-version names the newest release, says when later changes are in, and links to its notes', async ({ bank }) => {
  test.skip(!m, 'no v-tag in this checkout');
  const [, tag, ahead] = m!;
  const el = bank.locator('#app-version');
  await expect(el).toHaveText(`Version ${tag.slice(1)}${ahead ? ' and later changes' : ''}`);
  await expect(el.getByRole('link')).toHaveAttribute('href', `${REPO}/releases/tag/${tag}`);
});
