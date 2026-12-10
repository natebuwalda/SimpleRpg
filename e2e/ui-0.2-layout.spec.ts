import { expect, test } from '@playwright/test';
import { checkpoint, readCheckpoint, seed, steps } from './helpers';

test('play shell changes composition without duplicating the map or controls', async ({ page }) => {
  await seed(page);
  await expect(page.locator('.edition')).toHaveText('ITERATION 30');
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
  await expect(page.locator('[data-wave-monsters] summary')).toHaveCSS('font-family', /^Georgia/);
  expect(await page.locator('.game-shell').evaluate(el => getComputedStyle(el).getPropertyValue('--ui-selected').trim().toUpperCase())).toBe('#3F5F8C');
});

test('map details preserve position and return focus', async ({ page }) => {
  const chest = { position: { x: 5, y: 3 }, seed: 0 };
  await page.setViewportSize({ width: 360, height: 640 });
  const withChest = { ...checkpoint, position: { x: 4, y: 3 },
    world: { ...checkpoint.world, features: { chest, trap: null } },
    initialChestOpened: false, mapFeatures: { chestOpened: false, trapSpent: false, trapDetected: false, checkedPairs: [] } };
  await seed(page, withChest);
  const details = page.locator('[data-map-details]');
  const toggle = details.locator('summary');
  await expect(toggle).toBeVisible();
  await toggle.click();
  await expect(page.getByRole('button', { name: 'Open chest' })).toBeVisible();
  await expect(page.getByLabel('Monsters remaining')).toHaveText('3 monsters remain.');
  await steps(page, 'left');
  await page.setViewportSize({ width: 640, height: 360 });
  await expect(page.getByLabel('Position')).toHaveText('3, 3');
  await expect(details).toHaveAttribute('open', '');
  await details.getByRole('button', { name: 'Close map details' }).press('Escape');
  await expect(toggle).toBeFocused();
  await expect(details).not.toHaveAttribute('open', '');
  expect(await readCheckpoint(page)).toMatchObject({ mapFeatures: { chestOpened: false } });
});
