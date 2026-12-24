import { readCheckpoint } from './helpers';
import { test, expect } from '@playwright/test';
import { seed, steps, checkpoint, attack, losingFaces, startAdventure } from './helpers';
declare global {
  interface Window {
    __saveAttempts: string[];
  }
}

const threeWorld = {
  ...checkpoint.world,
  encounters: [
    {
      id: 'slime-1' as const,
      rarity: 'common' as const,
      affixes: [],
      species: 'slime' as const,
      position: { x: 5, y: 3 },
    },
    {
      id: 'slime-2' as const,
      rarity: 'common' as const,
      affixes: [],
      species: 'slime' as const,
      position: { x: 8, y: 6 },
    },
    {
      id: 'slime-3' as const,
      rarity: 'common' as const,
      affixes: [],
      species: 'slime' as const,
      position: { x: 15, y: 15 },
    },
  ],
};
test('short portrait controls fit with wider fallback text metrics', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await seed(page, { ...checkpoint, world: threeWorld });
  await page.addStyleTag({ content: '.description { font-family: monospace; font-size: 18px; }' });
  const down = (await page.getByRole('button', { name: 'Move down', exact: true }).boundingBox())!;
  expect(down.y + down.height).toBeLessThanOrEqual(568);
});
async function win(page: import('@playwright/test').Page) {
  await attack(page, [8, 8, 8, 8, 8, 1, 1, 1, 1]);
  await page.getByRole('button', { name: 'Return to map' }).tap();
}

test('three encounters clear independently, persist and become peaceful only at zero', async ({ page }) => {
  await seed(page, { ...checkpoint, world: threeWorld });
  await expect(page.getByLabel('Monsters remaining')).toHaveText('3 monsters remain.');
  await steps(page, 'down', 3);
  await steps(page, 'right', 4);
  await page.screenshot({ path: 'test-results/slimes-before.png', fullPage: true });
  await steps(page, 'right');
  await win(page);
  await expect(page.getByLabel('Monsters remaining')).toHaveText('2 monsters remain.');
  await expect(page.locator('.description')).not.toContainText('peaceful');
  await page.screenshot({ path: 'test-results/slimes-after.png', fullPage: true });
  await page.reload();
  await page.getByRole('button', { name: 'Resume', exact: true }).tap();
  await expect(page.getByLabel('Monsters remaining')).toHaveText('2 monsters remain.');
  expect((await readCheckpoint(page)).world).toEqual(threeWorld);
  await steps(page, 'up', 3);
  await steps(page, 'left', 2);
  await win(page);
  await expect(page.getByLabel('Monsters remaining')).toHaveText('1 monster remains.');
  await steps(page, 'right', 9);
  await steps(page, 'down', 12);
  await win(page);
  await expect(page.getByLabel('Monsters remaining')).toHaveText('0 monsters remain.');
  await expect(page.locator('.description')).toContainText('peaceful');
  await steps(page, 'down');
  await expect(page.getByLabel('Position')).toHaveText('15, 15');
  await page.reload();
  await page.getByRole('button', { name: 'Resume', exact: true }).tap();
  await expect(page.getByLabel('Monsters remaining')).toHaveText('0 monsters remain.');
  expect((await readCheckpoint(page)).completedEncounterIds).toEqual(['slime-2', 'slime-1', 'slime-3']);
});

test('Run and scrolling do not change living placements or defeated states', async ({ page }) => {
  await seed(page, { ...checkpoint, world: threeWorld, position: { x: 7, y: 6 } });
  await steps(page, 'right');
  await page.getByRole('button', { name: 'Run', exact: true }).tap();
  await expect(page.getByLabel('Position')).toHaveText('7, 6');
  await expect(page.getByLabel('Monsters remaining')).toHaveText('3 monsters remain.');
  expect((await readCheckpoint(page)).world).toEqual(threeWorld);
  await seed(page, {
    ...checkpoint,
    world: threeWorld,
    position: { x: 15, y: 14 },
    completedEncounterIds: ['slime-3'],
  });
  await steps(page, 'down');
  await steps(page, 'up', 10);
  await steps(page, 'down', 10);
  await expect(page.getByLabel('Position')).toHaveText('15, 15');
  await expect(page.getByLabel('Monsters remaining')).toHaveText('2 monsters remain.');
});

test('real New Game produces three unique traversable placements and preserves them on reload', async ({
  page,
}) => {
  await page.goto('./');
  await startAdventure(page);
  const original = await readCheckpoint(page);
  expect(original.world.encounters.map((s: { id: string }) => s.id)).toEqual([
    'slime-1',
    'slime-2',
    'slime-3',
  ]);
  expect(
    new Set(
      original.world.encounters.map(
        (s: { position: { x: number; y: number } }) => `${s.position.x},${s.position.y}`,
      ),
    ).size,
  ).toBe(3);
  for (const s of original.world.encounters) {
    expect(Number.isInteger(s.position.x) && Number.isInteger(s.position.y)).toBe(true);
    expect(s.position.x).toBeGreaterThanOrEqual(3);
    expect(s.position.x).toBeLessThanOrEqual(original.world.width - 4);
    expect(s.position.y).toBeGreaterThanOrEqual(3);
    expect(s.position.y).toBeLessThanOrEqual(original.world.height - 4);
    expect(s.position).not.toEqual(original.world.spawn);
    expect(original.world.tiles[s.position.y][s.position.x]).toMatch(/^[0-3]$/);
  }
  await expect(page.getByLabel('Monsters remaining')).toHaveText('3 monsters remain.');
  await page.reload();
  await page.getByRole('button', { name: 'Resume', exact: true }).tap();
  expect(await readCheckpoint(page)).toEqual(original);
});

test('Restart restores the same three after partial progress and defeat', async ({ page }) => {
  await seed(page, {
    ...checkpoint,
    world: threeWorld,
    position: { x: 7, y: 6 },
    hp: 2,
    completedEncounterIds: ['slime-1'],
  });
  await expect(page.getByLabel('Monsters remaining')).toHaveText('2 monsters remain.');
  await steps(page, 'right');
  await attack(page, losingFaces);
  await page.getByRole('button', { name: 'Restart adventure', exact: true }).tap();
  await expect(page.getByLabel('Monsters remaining')).toHaveText('3 monsters remain.');
  expect(await readCheckpoint(page)).toEqual({
    ...checkpoint,
    waveRules: 'rarity',
    earlyBlackMarketWave: expect.any(Number),
    world: threeWorld,
    initialWorld: threeWorld,
  });
  await steps(page, 'right', 2);
  await expect(page.getByRole('button', { name: 'Strike', exact: true })).toBeVisible();
});

test('invalid v16 never resurrects valid older saves in the browser', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('simple-rpg.save.v29', '{broken');
    localStorage.setItem(
      'simple-rpg.save.v2',
      JSON.stringify({
        version: 2,
        world: { version: 1, layout: 'woodland', width: 20, height: 20 },
        position: { x: 3, y: 3 },
        hp: 12,
        completedEncounterIds: [],
      }),
    );
    localStorage.setItem(
      'simple-rpg.save.v1',
      JSON.stringify({ version: 1, position: { x: 2, y: 2 }, hp: 12, completedEncounterIds: [] }),
    );
  });
  await page.goto('./');
  await expect(page.getByRole('button', { name: 'Reset roster', exact: true })).toBeVisible();
  await expect(page.getByRole('status', { name: 'Save status' })).toContainText('could not be read');
});
