import { readCheckpoint } from './helpers';
import { test, expect } from '@playwright/test';
import { seed, steps, checkpoint, attack, losingFaces, startAdventure, fixtureGeometry } from './helpers';
const range = (x: number, y: number) => `World columns ${x}–${x + 9}, rows ${y}–${y + 9}.`;
async function expectRange(page: import('@playwright/test').Page, x: number, y: number) {
  await expect(page.locator('#canvas')).toHaveAttribute('aria-description', range(x, y));
  await expect(page.locator('canvas')).toBeVisible();
}
test('buffered scrolling keeps reversals stable on both axes', async ({ page }) => {
  await seed(page, { ...checkpoint, position: { x: 6, y: 7 } });
  await expectRange(page, 0, 1);
  await expect(page.getByLabel('World size')).toHaveText('20 × 20 tiles');
  await steps(page, 'right');
  await expectRange(page, 1, 1);
  await steps(page, 'left', 3);
  await expectRange(page, 1, 1);
  await expect(page.getByLabel('Position')).toHaveText('4, 7');
  await steps(page, 'left');
  await expectRange(page, 0, 1);
  await steps(page, 'down');
  await expectRange(page, 0, 2);
  await steps(page, 'up', 3);
  await expectRange(page, 0, 2);
  await steps(page, 'up');
  await expectRange(page, 0, 1);
});
test('all edges stay visible and blocked movement and rotation preserve range', async ({ page }) => {
  test.setTimeout(120_000);
  await seed(page);
  await expectRange(page, 0, 0);
  await page.screenshot({ path: 'test-results/phone-world-spawn.png', fullPage: true });
  await steps(page, 'up');
  await steps(page, 'left');
  await expectRange(page, 0, 0);
  await steps(page, 'right', 13);
  await expectRange(page, 10, 0);
  await steps(page, 'right');
  await expectRange(page, 10, 0);
  await steps(page, 'down', 13);
  await expectRange(page, 10, 10);
  await steps(page, 'down');
  await expectRange(page, 10, 10);
  await expect(page.getByLabel('Position')).toHaveText('16, 16');
  await page.screenshot({ path: 'test-results/phone-world-far-corner.png', fullPage: true });
  for (const size of [
    { width: 320, height: 568 },
    { width: 844, height: 390 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(size);
    await expectRange(page, 10, 10);
    for (const button of await page
      .getByRole('button')
      .filter({ hasNotText: 'Return to characters' })
      .all()) {
      const box = (await button.boundingBox())!;
      expect(box.y + box.height).toBeLessThanOrEqual(size.height);
      expect(box.x + box.width).toBeLessThanOrEqual(size.width);
    }
  }
  await steps(page, 'left', 13);
  await expectRange(page, 0, 10);
  await steps(page, 'up', 13);
  await expectRange(page, 0, 0);
});

test('real New Game saves generated dimensions and placements through reload', async ({ page }) => {
  await page.goto('./');
  await startAdventure(page);
  const initial = await readCheckpoint(page);
  expect(initial.world).toMatchObject({ version: 6, tileset: 'forest' });
  for (const size of [initial.world.width, initial.world.height]) {
    expect(Number.isInteger(size)).toBe(true);
    expect(size).toBeGreaterThanOrEqual(20);
    expect(size).toBeLessThanOrEqual(40);
  }
  const saved = await page.evaluate(() => localStorage.getItem('simple-rpg.save.v29'));
  await page.reload();
  await page.getByRole('button', { name: 'New Character', exact: true }).click();
  await page.getByRole('button', { name: 'Cancel', exact: true }).tap();
  expect(await page.evaluate(() => localStorage.getItem('simple-rpg.save.v29'))).toBe(saved);
  await page.getByRole('button', { name: 'Resume', exact: true }).tap();
  await expect(page.getByLabel('Position')).toHaveText(`${initial.world.spawn.x}, ${initial.world.spawn.y}`);
  expect(await page.evaluate(() => localStorage.getItem('simple-rpg.save.v29'))).toBe(saved);
  await page.reload();
  await startAdventure(page);
  const fresh = await readCheckpoint(page, undefined, 1);
  expect(fresh.position).toEqual(fresh.world.spawn);
  expect(fresh.hp).toBe(9);
  expect(fresh.completedEncounterIds).toEqual([]);
  expect(fresh.world.tileset).toBe('forest');
});

test('far battle return, refresh, victory and clearing keep the world and view', async ({ page }) => {
  await seed(page, { ...checkpoint, position: { x: 15, y: 14 } });
  await expectRange(page, 9, 8);
  await steps(page, 'down');
  await page.getByRole('button', { name: 'Run', exact: true }).tap();
  await expect(page.getByLabel('Position')).toHaveText('15, 14');
  await expectRange(page, 9, 8);
  await steps(page, 'down');
  await attack(page);
  await page.reload();
  await page.getByRole('button', { name: 'Resume', exact: true }).tap();
  await expect(page.getByLabel('Hero health')).toHaveText('5 / 5 Health');
  await expectRange(page, 9, 8);
  await steps(page, 'down');
  await attack(page);
  await attack(page);
  await page.getByRole('button', { name: 'Return to map' }).tap();
  await expectRange(page, 9, 8);
  await steps(page, 'down');
  await expect(page.getByLabel('Position')).toHaveText('15, 15');
  await expectRange(page, 9, 9);
  await page.reload();
  await page.getByRole('button', { name: 'Resume', exact: true }).tap();
  await expectRange(page, 9, 9);
  expect(await readCheckpoint(page)).toMatchObject({
    ...checkpoint,
    inventory: expect.any(Object),
    gold: '1',
    hp: 3,
    position: { x: 15, y: 15 },
    completedEncounterIds: ['slime-1'],
    progression: { ...checkpoint.progression, xp: 1 },
  });
});

test('Restart preserves a rectangular world after defeat', async ({ page }) => {
  const rectangular = {
    ...fixtureGeometry(40, 30),
    encounters: [
      {
        id: 'slime-1' as const,
        rarity: 'common' as const,
        affixes: [],
        species: 'slime' as const,
        position: { x: 35, y: 25 },
      },
      ...checkpoint.world.encounters.slice(1),
    ],
  };
  await seed(page, { ...checkpoint, world: rectangular, position: { x: 35, y: 24 }, hp: 2 });
  await steps(page, 'down');
  await attack(page, losingFaces);
  await page.getByRole('button', { name: 'Restart adventure', exact: true }).tap();
  await expectRange(page, 0, 0);
  await expect(page.getByLabel('Position')).toHaveText('3, 3');
  expect(await readCheckpoint(page)).toEqual({
    ...checkpoint,
    waveRules: 'rarity',
    earlyBlackMarketWave: expect.any(Number),
    world: rectangular,
    initialWorld: rectangular,
  });
});
