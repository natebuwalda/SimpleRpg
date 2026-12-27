import { expect, test } from '@playwright/test';
import type { EncounterPlacement } from '../src/game/types';
import { attack, checkpoint, seed, steps } from './helpers';
import {
  expectOutlinedMapSprites,
  battleSpritePixelOrigin,
  mapSpriteOrigin,
  spritePixelMismatches,
  glowPixels,
} from './sprite-pixels';

test('six monsters fit a phone with distinct map outlines and battle glows', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const encounters = [
    { id: 'monster-1', species: 'slime', rarity: 'rare', affixes: ['guarded'], position: { x: 5, y: 4 } },
    {
      id: 'monster-2',
      species: 'thug',
      rarity: 'epic',
      affixes: ['swift', 'frenzied'],
      position: { x: 6, y: 4 },
    },
    { id: 'monster-3', species: 'ooze', rarity: 'common', affixes: [], position: { x: 7, y: 4 } },
    { id: 'monster-4', species: 'warg', rarity: 'common', affixes: [], position: { x: 5, y: 6 } },
    { id: 'monster-5', species: 'zombie', rarity: 'common', affixes: [], position: { x: 6, y: 6 } },
    { id: 'monster-6', species: 'fly', rarity: 'common', affixes: [], position: { x: 7, y: 6 } },
  ] satisfies [EncounterPlacement, ...EncounterPlacement[]];
  await seed(page, {
    ...checkpoint,
    wave: 6,
    waveRules: 'rarity',
    position: { x: 4, y: 4 },
    world: { ...checkpoint.world, encounters },
  });
  const inTile = async (index: 0 | 1 | 2, color: 'blue' | 'purple') =>
    glowPixels(page, await mapSpriteOrigin(page, encounters[index].position), 32, color);
  await expect(page.getByLabel('Monsters remaining')).toContainText('6 monsters');
  await page.getByText('Monsters', { exact: true }).click();
  const list = page.locator('[data-wave-monsters]');
  await expect(list).toContainText(/Slime.*Rare.*Guarded/);
  await expect(list).toContainText(/Thug.*Epic.*Swift.*Frenzied/);
  await expectOutlinedMapSprites(page, [await mapSpriteOrigin(page, encounters[0].position)], 'rare');
  await expectOutlinedMapSprites(page, [await mapSpriteOrigin(page, encounters[1].position)], 'epic');
  expect(await inTile(2, 'blue')).toBe(0);
  expect(await inTile(1, 'blue')).toBe(0);
  expect(await inTile(0, 'purple')).toBe(0);
  expect(await inTile(2, 'purple')).toBe(0);
  expect(
    await spritePixelMismatches(
      page,
      './sprites/monsters/slime-map.png',
      await mapSpriteOrigin(page, encounters[0].position),
    ),
  ).toBeLessThanOrEqual(1);
  await steps(page, 'right');
  await expect(page.getByLabel('Monster rarity')).toHaveText('Rare');
  await expect(
    page.locator('.combat-enemy').getByRole('button', { name: 'Guarded', exact: true }),
  ).toBeVisible();
  expect(await glowPixels(page, battleSpritePixelOrigin(page, 'enemy', 96, 91), 96, 'blue')).toBeGreaterThan(
    4,
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await expect(page.getByLabel('Position')).toHaveText('4, 4');
  expect(await inTile(0, 'blue')).toBeGreaterThan(4);
  await steps(page, 'right');
  await attack(page, [8, 8, 8, 8, 8, ...Array(11).fill(1)]);
  const result = page.getByRole('status', { name: 'Combat result' });
  await expect(result).toContainText('used Guarded to absorb 3 damage');
  await expect(result).not.toContainText('Shield absorbed');
  await attack(page, [8, 8, 8, 8, 8, 1, 1, 1, 1]);
  await expect(page.getByRole('heading', { name: 'Victory!' })).toBeVisible();
  await page.getByRole('button', { name: 'Return to map' }).click();
  await expect(page.getByLabel('Monsters remaining')).toContainText('5 monsters');
  expect(await inTile(0, 'blue')).toBe(0);
  await steps(page, 'up');
  await steps(page, 'right', 2);
  await steps(page, 'down');
  await expect(page.getByLabel('Monster rarity')).toHaveText('Epic');
  const enemy = page.locator('.combat-enemy');
  const swift = enemy.getByRole('button', { name: 'Swift', exact: true });
  const frenzied = enemy.getByRole('button', { name: 'Frenzied', exact: true });
  await expect(swift).toBeInViewport({ ratio: 1 });
  await expect(frenzied).toBeInViewport({ ratio: 1 });
  await swift.click();
  await expect(enemy.locator('#enemy-effect-detail')).toContainText('Doubles opening initiative dice');
  await frenzied.click();
  await expect(enemy.locator('#enemy-effect-detail')).toContainText('at half Health or lower');
  await frenzied.click();
  const melee = page.getByRole('button', { name: 'Strike', exact: true });
  expect(await melee.evaluate((button) => getComputedStyle(button, '::before').borderImageSource)).toContain(
    'button-focus.png',
  );
  expect(
    await glowPixels(page, battleSpritePixelOrigin(page, 'enemy', 96, 91), 96, 'purple'),
  ).toBeGreaterThan(4);
  expect(await glowPixels(page, battleSpritePixelOrigin(page, 'enemy', 96, 91), 96, 'blue')).toBe(0);
});
