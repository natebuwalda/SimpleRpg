import { expect, test } from '@playwright/test';
import { BIOME_IDS } from '../src/game/biomes';
import { selectWaveMonsters } from '../src/game/waves';
import { RARITY_ENCOUNTER_IDS } from '../src/game/types';
import { attack, checkpoint, fixtureGeometry, readCheckpoint, seed, steps } from './helpers';
import { mapSpriteOrigin, spritePixelMismatches } from './sprite-pixels';

const potion = 'health-potion:common:1';
const origin = { x: 9, y: 12 };
const entrance = { x: 10, y: 12 };
const bossPosition = { x: 12, y: 12 };
const room = { entrance, bossPosition, bossId: 'dire-boar' as const,
  footprint: Array.from({ length: 9 }, (_, index) => ({ x: 11 + index % 3, y: 11 + Math.floor(index / 3) })),
};
const geometry = fixtureGeometry(24, 24);
const tiles = geometry.tiles.map((row, y) => [...row].map((tile, x) => {
  if (x < 10 || x > 14 || y < 10 || y > 14) return tile;
  if (x === 10 && y === 12 || room.footprint.some(cell => cell.x === x && cell.y === y)) return '0';
  return '4';
}).join(''));
const positions = [{ x: 9, y: 11 }, { x: 5, y: 4 }, { x: 6, y: 4 }];

test('a phone player unlocks the boss room durably, reads Charge, and retries one Epic award', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const encounters = selectWaveMonsters(7, () => 0).map((entry, index) =>
    ({ ...entry, id: RARITY_ENCOUNTER_IDS[index], position: positions[index] }));
  const order = [...BIOME_IDS.filter(biome => biome !== 'forest'), 'forest' as const];
  await seed(page, { ...checkpoint, wave: 7, waveRules: 'rarity', position: origin,
    biomeRotation: { order, index: 7, blockStartWave: 5 },
    character: { ...checkpoint.character, attributes: { prowess: 5, cunning: 1, resistance: 2 },
      skills: { ...checkpoint.character.skills, melee: 5, evasion: 0 } },
    equipment: { weapon: 'weapon:melee:prowess:3', armor: null },
    consumables: { [potion]: 1 }, hp: 9,
    world: { ...geometry, tiles, encounters, bossRoom: room },
    completedEncounterIds: encounters.slice(1).map(entry => entry.id),
  });
  const status = page.getByLabel('Boss room status');
  const find = page.getByRole('button', { name: 'Find more monsters', exact: true });
  const retry = page.getByRole('button', { name: 'Retry save' });
  const resume = () => page.getByRole('button', { name: 'Resume', exact: true }).click();
  const blockOneWrite = () => page.evaluate(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.endsWith('.save.v26')) {
        Storage.prototype.setItem = write;
        throw Error('Quota');
      }
      write.call(this, key, value);
    };
  });
  await expect(status).toContainText('Boss room sealed');
  await steps(page, 'right');
  await expect(page.getByLabel('Position')).toHaveText('9, 12');
  await blockOneWrite();
  await steps(page, 'up');
  await attack(page, [...Array(16).fill(8), ...Array(4).fill(1)]);
  await expect(page.getByRole('heading', { name: 'Victory!' })).toBeVisible();
  await page.getByRole('button', { name: 'Back to clearing' }).click();
  await expect(status).toContainText('Retry save');
  await expect(find).toHaveCount(0);
  await steps(page, 'right');
  await expect(page.getByLabel('Position')).toHaveText('9, 12');
  expect((await readCheckpoint(page)).completedEncounterIds).toHaveLength(2);
  await retry.click();
  await expect(status).toContainText('Boss room unlocked');
  await expect(status).toContainText('10, 12');
  await page.reload();
  await resume();
  await expect(status).toContainText('Boss room unlocked');
  await expect(find).toHaveCount(0);
  await page.getByText('Items', { exact: true }).click();
  await page.getByRole('button', { name: 'Use item' }).click();
  await expect(page.getByLabel('Hero health')).toHaveText('11 / 13 HP');
  expect((await readCheckpoint(page)).consumables[potion]).toBeUndefined();
  const sprite = await mapSpriteOrigin(page, bossPosition);
  expect(await spritePixelMismatches(page, './sprites/bosses/dire-boar-map.png', sprite)).toBeLessThanOrEqual(1);
  await steps(page, 'right');
  await steps(page, 'left');
  await expect(page.getByLabel('Position')).toHaveText('9, 12');
  await steps(page, 'right', 3);
  await expect(page.getByRole('heading', { name: 'Dire Boar' })).toBeVisible();
  expect(await spritePixelMismatches(page, './sprites/bosses/dire-boar-battle.png', { x: 84, y: 68 })).toBeLessThanOrEqual(1);
  const cue = page.getByLabel('Next boss action');
  await expect(cue).toContainText('Attack');
  await attack(page, Array(34).fill(1));
  await expect(cue).toContainText('Wind-up');
  await attack(page, Array(22).fill(1));
  await expect(cue).toContainText('Charge');
  await expect(page.getByRole('status', { name: 'Combat result' })).toContainText('paws the ground');
  await attack(page, [...Array(16).fill(8), ...Array(22).fill(1)]);
  await expect(page.getByRole('status', { name: 'Combat result' })).toContainText('Charges');
  await blockOneWrite();
  const before = await readCheckpoint(page);
  await attack(page, [...Array(16).fill(8), ...Array(6).fill(1)]);
  await expect(page.getByRole('heading', { name: 'Victory!' })).toBeVisible();
  await expect(page.locator('#screen')).toContainText('Epic');
  expect((await readCheckpoint(page)).inventory).toEqual(before.inventory);
  await retry.click();
  await expect(page.getByRole('status', { name: 'Save status' })).toContainText('Adventure saved');
  await page.reload();
  await resume();
  await expect(status).toContainText('Dire Boar defeated');
  const after = await readCheckpoint(page);
  expect(after.completedEncounterIds).toContain('boss');
  expect(Object.entries(after.inventory).some(([piece, count]) => piece.includes(':epic:') && count === 1)).toBe(true);
  expect(after.progression).toMatchObject({ level: 2, xp: 7 });
  await expect(find).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
