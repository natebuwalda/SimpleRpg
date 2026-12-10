import { expect, test } from '@playwright/test';
import { readCheckpoint, seed } from './helpers';

test('play shell changes composition without duplicating the map or controls', async ({ page }) => {
  await seed(page);
  const beforeResize = await readCheckpoint(page);
  const hero = page.locator('.hero-region');
  const scene = page.locator('.scene-region');
  const context = page.locator('.context-region');
  for (const [width, height] of [[360, 640], [640, 360], [1280, 720]]) {
    await page.setViewportSize({ width, height });
    await expect(page.locator('#canvas canvas')).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Move up' })).toHaveCount(1);
    await expect(hero).toBeVisible();
    const [heroBox, sceneBox, contextBox] = await Promise.all([hero.boundingBox(), scene.boundingBox(), context.boundingBox()]);
    expect(heroBox && sceneBox && contextBox).not.toBeNull();
    if (width === 360) {
      expect(heroBox!.y).toBeLessThan(sceneBox!.y);
      expect(sceneBox!.y).toBeLessThan(contextBox!.y);
    } else if (width === 640) {
      expect(sceneBox!.x).toBeLessThan(heroBox!.x);
      expect(sceneBox!.x).toBeLessThan(contextBox!.x);
    } else {
      expect(heroBox!.x).toBeLessThan(sceneBox!.x);
      expect(sceneBox!.x).toBeLessThan(contextBox!.x);
    }
    expect(await readCheckpoint(page)).toEqual(beforeResize);
  }
  await expect(page.getByRole('heading', { name: 'Find your way.' })).toHaveCSS('font-family', /^Georgia/);
  expect(await page.locator('.game-shell').evaluate(el => getComputedStyle(el).getPropertyValue('--ui-selected').trim().toUpperCase())).toBe('#3F5F8C');
});
