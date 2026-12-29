import { test, expect } from '@playwright/test';
import { createServer } from 'vite';
import { checkpoint, wrapCheckpoint, readCheckpoint, steps, setCombatFaces } from './helpers';

test('Master Thief retains Prepare and Exploit and collects Mug once after reload', async ({ page }) => {
  const key = 'simple-rpg.acceptance.save.v29';
  const save = wrapCheckpoint({
    ...checkpoint,
    position: { x: 14, y: 15 },
    character: { ...checkpoint.character, classId: 'rogue' },
    progression: { ...checkpoint.progression, level: 10 },
    currentResources: 2,
  });
  const server = await createServer({
    configFile: false,
    cacheDir: 'node_modules/.vite-master-thief',
    base: '/SimpleRpg/acceptance/',
    server: { host: '127.0.0.1', port: 0, watch: null, hmr: false },
  });
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  try {
    await server.listen();
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto(server.resolvedUrls!.local[0]!);
    await page.evaluate(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)), { key, save });
    await page.reload();
    await button('View').click();
    await button('Choose Rogue path').click();
    await button('Choose Master Thief').click();
    await expect(page.getByLabel('Character class')).toHaveText('Master Thief');
    await page.reload();
    await button('Resume').click();
    await steps(page, 'right');
    await expect(button('Opening Prepare')).toBeVisible();
    await expect(button('Prepare')).toBeEnabled();
    await expect(button('Mug')).toBeDisabled();
    await setCombatFaces(page, Array(80).fill(1));
    await button('Strike').click();
    await expect(button('Exploit')).toBeEnabled();
    await expect(button('Mug')).toBeEnabled();
    await expect(page.getByLabel('Mug reward')).toContainText('+1 gold on victory');
    for (const stacks of [2, 3]) {
      await button('Strike').click();
      await expect(page.getByLabel('Mug reward')).toContainText('+' + stacks + ' gold');
    }
    await expect(page.getByLabel('Mug reward')).toContainText('+ 1 consumable');
    for (const [width, height] of [
      [320, 568],
      [844, 390],
      [1280, 800],
    ] as const) {
      await page.setViewportSize({ width, height });
      await page.evaluate(() => window.scrollTo(0, 0));
      await expect(button('Mug')).toBeInViewport({ ratio: 1, timeout: 2000 });
    }
    await setCombatFaces(page, [8, 8, 8, 8, 8, ...Array(70).fill(1)]);
    await button('Mug').click();
    await expect(page.getByLabel('Battle rewards')).toContainText('Mug +3 gold');
    const saved = await readCheckpoint(page, key);
    expect(saved.gold).toBe('4');
    expect(Object.values(saved.consumables).reduce<number>((sum, count) => sum + (count ?? 0), 0)).toBe(3);
    await page.reload();
    await button('Resume').click();
    await expect(page.getByLabel('Position')).toBeVisible();
    expect(await readCheckpoint(page, key)).toMatchObject({ gold: '4', consumables: saved.consumables });
  } finally {
    await page.close();
    await server.close();
  }
});
