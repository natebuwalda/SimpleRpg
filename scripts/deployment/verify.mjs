import assert from 'node:assert/strict';
import { appendFileSync } from 'node:fs';
import { chromium, expect } from '@playwright/test';
import { createServer, preview } from 'vite';

const base = '/SimpleRpg/';
const live = new URL(base, 'https://natebuwalda.github.io');
const editions = JSON.parse(process.env.EDITIONS);
const expected = process.env.ENTRIES ? JSON.parse(process.env.ENTRIES) : null;
const entries = {};
const lanes = ['production', 'beta', 'acceptance'];
const server = expected
  ? null
  : await preview({
      configFile: false,
      base,
      build: { outDir: process.env.SITE_DIR ?? 'site' },
      preview: { host: '127.0.0.1', port: 4193, strictPort: true },
    });
const root = server ? new URL(base, 'http://127.0.0.1:4193') : live;
const helpers = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null, hmr: false },
  optimizeDeps: { noDiscovery: true },
});
const browser = await chromium.launch();
try {
  const { startAdventure } = await helpers.ssrLoadModule('/e2e/helpers.ts');
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('response', (response) => {
    if (response.status() >= 400) errors.push(response.status() + ' ' + response.url());
  });
  const snapshot = () =>
    page.evaluate(() =>
      Object.fromEntries(Object.entries(localStorage).filter(([key]) => key.includes('.save.'))),
    );
  const saves = {};
  for (const lane of lanes) {
    const path = lane === 'production' ? '' : lane + '/';
    const url = new URL(path, root);
    url.searchParams.set('verify', String(Date.now()));
    if (expected) assert.match(expected[lane], /^\/SimpleRpg\//);
    const script = page.locator('script[type="module"][src]').first();
    await expect(async () => {
      const response = await page.goto(url.href);
      assert.equal(response.status(), 200);
      entries[lane] = await script.getAttribute('src', { timeout: 3000 });
      assert.ok(entries[lane].startsWith(url.pathname + 'assets/'));
      if (expected) assert.equal(entries[lane], expected[lane]);
    }).toPass({ timeout: 60000, intervals: [2000, 5000] });
    if (!expected && lane !== process.env.LANE) {
      const current = await page.request.get(new URL(path, live).href);
      assert.equal(current.status(), 200);
      assert.ok((await current.text()).includes('src="' + entries[lane] + '"'), lane + ' entry would change');
    }
    await expect(page.locator('.edition')).toHaveText(editions[lane]);
    const resume = page.getByRole('button', { name: 'Resume', exact: true });
    await expect(resume).toHaveCount(0);
    assert.deepEqual(await snapshot(), saves);
    await startAdventure(page);
    const after = await snapshot();
    const added = Object.keys(after).filter((key) => !(key in saves));
    assert.equal(added.length, 1);
    const prefix = lane === 'production' ? 'simple-rpg' : 'simple-rpg.' + lane;
    assert.ok(added[0].startsWith(prefix + '.save.v'));
    saves[added[0]] = after[added[0]];
    assert.deepEqual(after, saves);
    await page.reload();
    await resume.click();
    await expect(page.getByLabel('Position')).toBeVisible();
    assert.deepEqual(await snapshot(), saves);
    console.log(lane, editions[lane], entries[lane], added[0]);
  }
  assert.deepEqual(errors, []);
  if (server) appendFileSync(process.env.GITHUB_OUTPUT, 'entries=' + JSON.stringify(entries) + '\n');
} finally {
  await browser.close();
  await helpers.close();
  await server?.close();
}
