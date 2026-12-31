import { test, expect } from '@playwright/test';
import { createServer } from 'vite';
import { checkpoint, wrapCheckpoint, steps, setCombatFaces } from './helpers';
test('Guardian brings a Squire into battle', async ({ page }, info) => {
  const save = wrapCheckpoint({
    ...checkpoint,
    character: { ...checkpoint.character, classId: 'warrior' },
    progression: { ...checkpoint.progression, level: 10 },
    equipment: { weapon: 'weapon:melee:prowess:6', armor: 'armor:cunning-resistance:6' },
    position: { x: 14, y: 15 },
  });
  const server = await createServer({
    configFile: false,
    cacheDir: 'node_modules/.vite-guardian',
    base: '/SimpleRpg/acceptance/',
    server: { host: '127.0.0.1', port: 0, watch: null, hmr: false },
  });
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    await server.listen();
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto(server.resolvedUrls!.local[0]!);
    await page.evaluate(
      (value) => localStorage.setItem('simple-rpg.acceptance.save.v29', JSON.stringify(value)),
      save,
    );
    await page.reload();
    await button('View').click();
    await button('Choose Warrior path').click();
    await page.getByRole('radio', { name: 'Guardian' }).check();
    await button('Choose Guardian').click();
    await expect(page.getByLabel('Character class')).toHaveText('Guardian');
    await page.reload();
    await button('Resume').click();
    await setCombatFaces(page, Array(2500).fill(1));
    await steps(page, 'right');
    await expect(page.locator('.hero-row')).toHaveText('Front row');
    await expect(page.locator('.squire-panel')).toContainText('Squire');
    for (const [width, height] of [
      [320, 568],
      [844, 390],
      [1280, 800],
    ] as const) {
      await page.setViewportSize({ width, height });
      await expect(button('Run')).toBeInViewport({ ratio: 0.95 });
      await page.screenshot({ path: info.outputPath('guard-' + width + '.png') });
    }
    await setCombatFaces(page, Array(2500).fill(1));
    await expect(button('Interpose')).toBeDisabled();
    await button('Momentum').click();
    await button('Interpose').click();
    await expect(page.locator('.squire-panel')).toContainText('Guarded');
    await expect(button('Reprisal')).toBeDisabled();
    await expect(button('Interpose')).toBeDisabled();
    await button('Momentum').click();
    await expect(button('Reprisal')).toBeEnabled();
    await button('Reprisal').click();
    await expect(button('Reprisal')).toBeDisabled();
    // Strike misses (17 vs 4), Squire cowers, Slime targets it and lands three hits.
    // Interpose catches the first attack. Four more exhaust the Squire's 12 HP.
    for (let i = 0; i < 5; i++) {
      await setCombatFaces(page, [...Array(22).fill(1), 9, 9, 9, 9, ...Array(50).fill(1)]);
      await button('Strike').click();
    }
    await expect(page.locator('.squire-panel')).toContainText('Squire down');
    await setCombatFaces(page, Array(2500).fill(1));
    await button('Momentum').click();
    await button('Momentum').click();
    await expect(button('Stand Firm')).toBeDisabled();
    await button('Momentum').click();
    await expect(button('Stand Firm')).toBeEnabled();
    for (const [width, height] of [
      [320, 568],
      [844, 390],
      [1280, 800],
    ] as const) {
      await page.setViewportSize({ width, height });
      await page.evaluate(async () => {
        await new Promise(requestAnimationFrame);
        await new Promise(requestAnimationFrame);
        window.scrollTo({ top: 0, behavior: 'instant' });
      });
      await page.screenshot({ path: info.outputPath('wounded-' + width + '.png') });
      for (const action of ['Stand Firm', 'Run'])
        await expect.soft(button(action)).toBeInViewport({ ratio: 1, timeout: 1500 });
    }
    await button('Stand Firm').click();
    await expect(page.locator('.squire-panel')).toContainText('3/12 HP');
    await expect(button('Interpose')).toBeDisabled();
    expect(errors).toEqual([]);
  } finally {
    await server.close();
  }
});
