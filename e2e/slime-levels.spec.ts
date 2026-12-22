import { expect, test, type Page } from '@playwright/test';
import {
  attack,
  checkpoint,
  seed,
  steps,
  walkToEncounter,
  worldWithSpecies,
  readCheckpoint,
  readRoster,
} from './helpers';

const cleared = {
  ...checkpoint,
  completedEncounterIds: checkpoint.world.encounters.map((slime) => slime.id),
};
const waveLabel = (page: Page) => page.getByLabel('Current wave', { exact: true });
const find = (page: Page) =>
  page.getByRole('button', { name: /^Find (more monsters|in next biome)$/, exact: true });
const resume = (page: Page) => page.getByRole('button', { name: 'Resume', exact: true }).click();

test('Find saves named monsters and pays their individual threat as XP', async ({ page }) => {
  await seed(page, cleared);
  await expect(waveLabel(page)).toHaveText('Wave 1');
  // A repeatable two-Rare wave for checking the saved roster and higher rewards.
  await page.evaluate(() => {
    Math.random = () => 0.026;
  });
  await find(page).click();
  await expect(waveLabel(page)).toHaveText('Wave 2');
  const monsters = page.locator('[data-wave-monsters]');
  const saved = await readCheckpoint(page);
  const roster = saved.world.encounters.map(
    ({ position: { x, y }, species }) =>
      `${species[0].toUpperCase() + species.slice(1)} · Easy · Rare · (${x}, ${y})`,
  );
  expect(saved.world.encounters.map((entry) => entry.species)).toEqual(['slime', 'thug']);
  const entries = monsters.locator('.detail-content > ul > li');
  await monsters.locator('summary').click();
  await expect(entries).toContainText(roster);
  await page.reload();
  await resume(page);
  await expect(waveLabel(page)).toHaveText('Wave 2');
  await monsters.locator('summary').click();
  await expect(entries).toContainText(roster);
  const { prior } = await walkToEncounter(page, 'thug');
  await expect(page.getByRole('heading', { name: 'Thug', exact: true })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Turn Order' })).toContainText('Thug');
  await expect(page.getByLabel('Enemy health')).toHaveText('4 / 4 Health');
  await expect(page.locator('.combat-result')).toContainText('vs 4d10 defense');
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await expect(page.getByLabel('Position')).toHaveText(`${prior.x}, ${prior.y}`);
  await walkToEncounter(page, 'thug');
  await expect(page.getByRole('heading', { name: 'Thug', exact: true })).toBeVisible();
  await attack(page, [8, 8, 8, 8, 8, 1, 1, 1, 1]);
  await expect(page.locator('#screen')).toContainText('Thug defeated.');
  await expect(page.locator('#screen')).toContainText('+2 XP.');
  await page.getByText('Roll details', { exact: true }).click();
  await expect(page.getByText('Thug defense dice', { exact: true })).toBeVisible();
  await page.reload();
  await resume(page);
  await expect(waveLabel(page)).toHaveText('Wave 2');
  await monsters.locator('summary').click();
  await expect(entries.nth(1)).toContainText(`${roster[1]} · Defeated`);
  expect(Object.values((await readCheckpoint(page)).inventory)).toEqual([1]);
  await page.getByText('Character', { exact: true }).click();
  await expect(page.getByLabel('Character progression')).toContainText('2 / 5 total XP');
});

test('Restart after a boosted defeat preserves advancement and restores level one', async ({ page }) => {
  await seed(page, {
    ...checkpoint,
    wave: 2,
    earlyBlackMarketWave: null,
    world: worldWithSpecies(checkpoint.world, ['thug', 'warg', 'slime']),
    hp: 2,
    position: { x: 14, y: 15 },
    progression: { ...checkpoint.progression, level: 3, xp: 2 },
  });
  await page.getByText('Monsters', { exact: true }).click();
  await expect(page.locator('[data-wave-monsters] li').first()).toContainText('Thug · Easy');
  await steps(page, 'right');
  await expect(page.getByLabel('Monster difficulty')).toHaveText('Easy');
  await attack(page, [...Array(9).fill(1), ...Array(4).fill(8), ...Array(4).fill(1)]);
  await expect(page.getByRole('heading', { name: 'Defeated', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Restart adventure', exact: true }).click();
  await expect(waveLabel(page)).toHaveText('Wave 1');
  await expect(page.getByLabel('Hero health')).toHaveText('5 / 5 Health');
  await page.getByText('Monsters', { exact: true }).click();
  await expect(page.locator('[data-wave-monsters] li')).toHaveText([
    'Slime · Easy · Common · (15, 15)',
    'Slime · Easy · Common · (8, 8)',
    'Slime · Easy · Common · (10, 10)',
  ]);
  await page.getByText('Character', { exact: true }).click();
  await expect(page.getByLabel('Character progression')).toContainText(
    'Level 3 · 17 / 30 total XP · 4 points available',
  );
});

test('only one tab advances a cleared wave', async ({ page, context }) => {
  await seed(page, cleared);
  const other = await context.newPage();
  await other.goto('./');
  await resume(other);
  await page.bringToFront();
  await find(page).click();
  await expect(waveLabel(page)).toHaveText('Wave 2');
  await other.bringToFront();
  await find(other).click();
  await expect(other.getByRole('status', { name: 'Save status' })).toContainText('changed in another tab');
  const wave = await readCheckpoint(other);
  expect((await readRoster(other)).slots[0].revision).toBe(2);
  expect(wave.wave).toBe(2);
});

for (const size of [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
  { width: 844, height: 390 },
]) {
  test(`cleared final wave has no Find action at ${size.width}x${size.height}`, async ({ page }) => {
    await page.setViewportSize(size);
    await seed(page, {
      ...cleared,
      wave: 1022,
      world: worldWithSpecies(checkpoint.world, ['pudding', 'mantis', 'ghast']),
    });
    await expect(waveLabel(page)).toHaveText('Wave 1022');
    await expect(waveLabel(page)).toBeInViewport();
    const label = (await waveLabel(page).boundingBox())!;
    const map = (await page.locator('#canvas').boundingBox())!;
    expect(label.y + label.height).toBeLessThanOrEqual(map.y);
    await expect(page.locator('#screen')).toContainText('There are no higher waves.');
    await expect(find(page)).toHaveCount(0);
    await page.getByText('Monsters', { exact: true }).click();
    await expect(page.locator('[data-wave-monsters] li')).toHaveCount(3);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(size.width);
  });
}
