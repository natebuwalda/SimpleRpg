import { LootRoller } from '../src/game/loot';
import { expect, test, type Page } from '@playwright/test';
import { nextBiome } from '../src/game/biome-rotation';
import { featureRandom, resolveTrapAttack, type MapFeatureLayout } from '../src/game/map-features';
import { readConsumable } from '../src/game/consumables';
import { checkpoint, readCheckpoint, seed, steps, worldWithSpecies } from './helpers';

const chest = { position: { x: 5, y: 3 }, seed: 0 };
const initialProgress = { chestOpened: false, trapSpent: false, trapDetected: false, checkedPairs: [] };
const tutorial = {
  ...checkpoint,
  world: { ...checkpoint.world, features: { chest, trap: null } },
  initialChestOpened: false,
  mapFeatures: initialProgress,
};

function failNextSave(page: Page) {
  return page.evaluate(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      Storage.prototype.setItem = write;
      if (key.endsWith('.save.v29')) throw Error('quota');
      write.call(this, key, value);
    };
  });
}

function later(kind: 'chest' | 'floor', detected: boolean, hp = 5) {
  const biome = nextBiome(1, null, () => 0);
  const position = kind === 'chest' ? chest.position : { x: 4, y: 3 };
  const trap = { kind, position, tier: 1, seed: 0 } as NonNullable<MapFeatureLayout['trap']>;
  while (!resolveTrapAttack(trap, 2, checkpoint.character, featureRandom(trap.seed)).damage) trap.seed++;
  const tiles = [...checkpoint.world.tiles];
  if (kind === 'floor') tiles[3] = tiles[3].slice(0, 4) + '2' + tiles[3].slice(5);
  return {
    ...checkpoint,
    wave: 2,
    hp,
    shops: [],
    earlyBlackMarketWave: null,
    biomeRotation: biome.rotation,
    world: {
      ...worldWithSpecies(checkpoint.world, ['slime', 'warg', 'thug']),
      tileset: biome.tileset,
      tiles,
      features: { chest, trap },
    },
    position: kind === 'chest' ? { x: 4, y: 3 } : checkpoint.position,
    mapFeatures: { ...initialProgress, trapDetected: detected, checkedPairs: [{ cunning: 3, detection: 2 }] },
  };
}

test('a tutorial chest claim saves once and a failed write can be retried', async ({ page }) => {
  await seed(page, tutorial);
  const open = page.getByRole('button', { name: 'Open chest' });
  await expect(open).toHaveCount(0);
  await steps(page, 'right');
  await expect(open).toBeVisible();
  await failNextSave(page);
  await open.focus();
  await page.keyboard.press('Enter');
  const retry = page.getByRole('button', { name: 'Retry save' });
  await expect(retry).toBeVisible();
  await expect(retry).toBeFocused();
  await expect(page.getByRole('button', { name: 'Move left' })).toBeDisabled();
  await expect(page.getByRole('status', { name: 'Save status' })).toContainText(
    'Retry save or return to characters',
  );
  expect(await readCheckpoint(page)).toMatchObject({
    mapFeatures: { chestOpened: false },
    consumables: checkpoint.consumables,
  });
  await retry.click();
  await expect(page.getByRole('status', { name: 'Map result' })).toContainText('Found');
  expect(await readCheckpoint(page)).toMatchObject({
    initialChestOpened: true,
    mapFeatures: { chestOpened: true },
  });
  await page.reload();
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  await expect(open).toHaveCount(0);
});

test('a hidden floor trap leaves no warning, deals damage on entry and cannot fire twice', async ({
  page,
}) => {
  const cp = later('floor', false);
  await seed(page, cp);
  await expect(page.locator('#canvas')).not.toHaveAttribute('aria-description', /Trap/);
  await steps(page, 'right');
  await expect(page.getByRole('status', { name: 'Map result' })).toContainText('Trap (Tier 1)');
  const triggered = await readCheckpoint(page);
  expect(triggered.hp).toBeLessThan(cp.hp);
  expect(triggered).toMatchObject({ mapFeatures: { trapSpent: true } });
  await steps(page, 'left');
  await steps(page, 'right');
  expect((await readCheckpoint(page)).hp).toBe(triggered.hp);
});

for (const viewport of [
  { width: 320, height: 568 },
  { width: 844, height: 390 },
]) {
  test(`a detected trapped chest warns before opening at ${viewport.width}×${viewport.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    const saved = later('chest', true);
    let seedNumber = 0;
    while (seedNumber < 500) {
      const reward = new LootRoller(2, featureRandom(seedNumber)).chest();
      if (reward.kind === 'consumable' && readConsumable(reward.item)?.rarity === 'rare') break;
      seedNumber++;
    }
    expect(seedNumber).toBeLessThan(500);
    await seed(page, {
      ...saved,
      world: { ...saved.world, features: { ...saved.world.features, chest: { ...chest, seed: seedNumber } } },
    });
    const open = page.getByRole('button', { name: 'Open chest' });
    await expect(open).toHaveAccessibleDescription('Trap (Tier 1) detected.');
    await expect(page.locator('#canvas')).toHaveAttribute('aria-description', /Trapped chest/);
    await failNextSave(page);
    await open.tap();
    const result = page.getByRole('status', { name: 'Map result' });
    await expect(page.getByRole('button', { name: 'Retry save' })).toBeVisible();
    await expect(result).toHaveCount(0);
    expect(await readCheckpoint(page)).toMatchObject({
      hp: saved.hp,
      consumables: saved.consumables,
      mapFeatures: { chestOpened: false },
    });
    await page.getByRole('button', { name: 'Retry save' }).tap();
    await expect(result).toContainText(/Trap \(Tier 1\).*Found/);
    await expect(result.locator('.rarity-rare')).toHaveText('Rare');
    await expect(result).toBeInViewport({ ratio: 1 });
    await expect
      .poll(() =>
        result.evaluate((card) => {
          const { top, bottom } = card.getBoundingClientRect();
          return Math.min(top, window.innerHeight - bottom);
        }),
      )
      .toBeGreaterThanOrEqual(4);
    expect(await page.locator('.nearby-chest').getByRole('status', { name: 'Map result' }).count()).toBe(1);
    await expect(open).toHaveCount(0);
    const reward = new LootRoller(2, featureRandom(seedNumber)).chest();
    expect(await readCheckpoint(page)).toMatchObject({
      consumables: { [reward.item]: 1 },
      mapFeatures: { chestOpened: true, trapSpent: true },
    });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      viewport.width,
    );
  });
}

test('an undetected lethal chest trap reaches a saved defeat without a reward', async ({ page }) => {
  const cp = later('chest', false, 1);
  await seed(page, cp);
  const open = page.getByRole('button', { name: 'Open chest' });
  await expect(open).toHaveAccessibleDescription('');
  await open.click();
  await expect(page.getByRole('button', { name: 'Restart adventure', exact: true })).toBeVisible();
  await expect(page.getByRole('status', { name: 'Map result' })).toContainText('Trap (Tier 1)');
  expect(await readCheckpoint(page)).toMatchObject({
    mapFeatures: { chestOpened: false, trapSpent: true },
    consumables: cp.consumables,
    inventory: cp.inventory,
  });
});
