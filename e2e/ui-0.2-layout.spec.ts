import { expect, test } from '@playwright/test';
import { checkpoint, readCheckpoint, seed, steps } from './helpers';

test('play shell changes composition without duplicating the map or controls', async ({ page }) => {
  await seed(page);
  await expect(page.locator('.edition')).toHaveText('ITERATION 43');
  const beforeResize = await readCheckpoint(page);
  const hero = page.locator('.hero-region');
  const scene = page.locator('.scene-region');
  const context = page.locator('.context-region');
  for (const [width, height] of [
    [320, 568],
    [360, 640],
    [640, 360],
    [1280, 720],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect(page.locator('#canvas canvas')).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Move up' })).toHaveCount(1);
    await expect(hero).toBeVisible();
    const [heroBox, sceneBox, contextBox] = await Promise.all([
      hero.boundingBox(),
      scene.boundingBox(),
      context.boundingBox(),
    ]);
    expect(heroBox && sceneBox && contextBox).not.toBeNull();
    if (width <= 360) {
      expect(heroBox!.y).toBeLessThan(sceneBox!.y);
      expect(sceneBox!.y).toBeLessThan(contextBox!.y);
    } else if (width === 640) {
      expect(sceneBox!.x).toBeLessThan(heroBox!.x);
      expect(sceneBox!.x).toBeLessThan(contextBox!.x);
    } else {
      const portrait = page.locator('.map-rail-portrait');
      await expect(portrait).toBeVisible();
      expect((await portrait.boundingBox())!.x).toBeLessThan(sceneBox!.x);
      expect(heroBox!.y + heroBox!.height).toBeLessThan(sceneBox!.y);
      expect(sceneBox!.x).toBeLessThan(contextBox!.x);
    }
    await expect(scene).toHaveCSS('border-image-source', /panel-major\.png/);
    await expect(context).toHaveCSS('border-image-source', /panel-inner\.png/);
    const move = page.getByRole('button', { name: 'Move up' });
    await move.evaluate((button) => button.focus({ preventScroll: true }));
    await page.keyboard.press('Tab');
    await page.keyboard.press('Shift+Tab');
    await expect(move).toBeFocused();
    await page.evaluate(() => window.scrollTo(0, 0));
    expect(await move.evaluate((button) => getComputedStyle(button, '::before').borderImageSource)).toMatch(
      /button-focus\.png/,
    );
    for (const control of await page
      .getByRole('navigation', { name: 'Movement' })
      .getByRole('button')
      .all()) {
      const bounds = (await control.boundingBox())!;
      expect(bounds.width).toBeGreaterThanOrEqual(48);
      expect(bounds.height).toBeGreaterThanOrEqual(48);
      await expect(control).toBeInViewport({ ratio: 1 });
    }
    const mapToggle = page.locator('[data-map-details] summary');
    await expect(mapToggle).toHaveCSS('display', 'list-item');
    await expect(mapToggle).toHaveCSS('border-image-source', 'none');
    await expect(mapToggle).toHaveCSS('font-family', /^Georgia/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    expect(await readCheckpoint(page)).toEqual(beforeResize);
  }
  await expect(hero.locator('[data-hero-name]')).toHaveText(checkpoint.character.name);
  await expect(hero.getByLabel('Stamina')).toContainText('0 / 5 Stamina');
  await expect(hero.locator('.battle-meter')).toHaveCount(2);
  await expect(page.locator('[data-wave-monsters] summary')).toHaveCSS('font-family', /^Georgia/);
  expect(
    await page
      .locator('.game-shell')
      .evaluate((el) => getComputedStyle(el).getPropertyValue('--ui-selected').trim().toUpperCase()),
  ).toBe('#3F5F8C');
});

test('map details preserve position and return focus', async ({ page }) => {
  const chest = { position: { x: 5, y: 3 }, seed: 0 };
  await page.setViewportSize({ width: 360, height: 640 });
  const withChest = {
    ...checkpoint,
    position: { x: 4, y: 3 },
    world: { ...checkpoint.world, features: { chest, trap: null } },
    initialChestOpened: false,
    mapFeatures: { chestOpened: false, trapSpent: false, trapDetected: false, checkedPairs: [] },
  };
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
  await toggle.click();
  await expect(details).not.toHaveAttribute('open', '');
  await toggle.press('Enter');
  await expect(details).toHaveAttribute('open', '');
  await toggle.press('Escape');
  await expect(toggle).toBeFocused();
  await expect(details).not.toHaveAttribute('open', '');
  expect(await readCheckpoint(page)).toMatchObject({ mapFeatures: { chestOpened: false } });
});

test('map separates active effects from Rogue vitals and keeps movement visible', async ({ page }) => {
  await seed(page, {
    ...checkpoint,
    character: { ...checkpoint.character, classId: 'rogue' },
    currentResources: 0,
    activeElixir: { item: 'cunning-elixir:rare:1', remaining: 2 },
  });
  const hero = page.locator('.map-hero');
  await expect(hero.getByLabel('Opportunity', { exact: true })).toHaveText('0 / 7 Opportunity');
  await expect(hero.locator('.battle-meter-resources')).toHaveCSS('--battle-meter-fill', '0%');
  for (const [width, height] of [
    [320, 568],
    [640, 360],
    [1280, 800],
  ] as const) {
    await page.setViewportSize({ width, height });
    const summary = await hero.locator('.map-summary').boundingBox();
    const effects = await hero.getByRole('group', { name: 'Hero effects' }).boundingBox();
    expect(effects!.y).toBeGreaterThanOrEqual(summary!.y + summary!.height);
    await expect(page.getByRole('button', { name: 'Move down' })).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});
