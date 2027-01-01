import { expect, test, type Page } from '@playwright/test';
import type { MonsterId } from '../src/game/monsters';
import { attack, checkpoint, seed, steps } from './helpers';
import { battleSpritePixelOrigin, mapSpriteOrigin, spritePixelMismatches } from './sprite-pixels';

const neighborTiles = [
  { x: 7, y: 6 },
  { x: 6, y: 7 },
  { x: 5, y: 6 },
];
const directions = ['right', 'down', 'left'];
const families = {
  Jelly: ['slime', 'ooze', 'pudding'],
  Bandit: ['thug', 'enforcer', 'raider'],
  Wolf: ['warg', 'hellhound', 'cerberus'],
  Undead: ['zombie', 'ghoul', 'ghast'],
  Bug: ['fly', 'bombardier', 'mantis'],
  Dragon: ['drake', 'wyvern', 'wyrm'],
} as const;

function worldWithMonsters(species: readonly MonsterId[]) {
  return {
    ...checkpoint.world,
    encounters: checkpoint.world.encounters.map((placement, index) => ({
      ...placement,
      species: species[index],
      position: neighborTiles[index],
    })),
  };
}

async function mapMismatches(page: Page, species: MonsterId, position: { x: number; y: number }) {
  return spritePixelMismatches(
    page,
    `./sprites/monsters/${species}-map.png`,
    await mapSpriteOrigin(page, position),
  );
}

async function expectBattleMonster(page: Page, species: MonsterId) {
  await expect(page.locator('#canvas')).toHaveAttribute('aria-description', 'Battle scene.');
  expect(
    await spritePixelMismatches(
      page,
      `./sprites/monsters/${species}-battle.png`,
      battleSpritePixelOrigin(page, 'enemy', 96, 91),
    ),
    species,
  ).toBeLessThanOrEqual(1);
}

for (const [family, species] of Object.entries(families)) {
  test(`${family} species use their own map and battle sprites`, async ({ page }) => {
    await seed(page, { ...checkpoint, wave: 8, world: worldWithMonsters(species), position: { x: 6, y: 6 } });
    await page.evaluate(() => {
      Math.random = () => 0;
    });
    for (const [index, id] of species.entries()) {
      expect(await mapMismatches(page, id, neighborTiles[index]), id).toBeLessThanOrEqual(1);
      await steps(page, directions[index]);
      await expectBattleMonster(page, id);
      await page.getByRole('button', { name: 'Run', exact: true }).tap();
      await expect(page.getByLabel('Position', { exact: true })).toHaveText('6, 6');
      expect(await mapMismatches(page, id, neighborTiles[index]), id).toBeLessThanOrEqual(1);
    }
  });
}

test('a defeated monster leaves the stage and its marker stays gone after a reload', async ({ page }) => {
  const position = { x: 15, y: 15 };
  await seed(page, { ...checkpoint, position: { x: 14, y: 15 } });
  expect(await mapMismatches(page, 'slime', position)).toBeLessThanOrEqual(1);
  await steps(page, 'right');
  await expectBattleMonster(page, 'slime');
  await attack(page, [8, 8, 8, 8, 8, 1, 1, 1, 1]);
  await expect(page.getByRole('heading', { name: 'Victory!' })).toBeVisible();
  await expect(page.locator('#canvas canvas')).not.toHaveAttribute('data-motion', /.+/);
  expect(
    await spritePixelMismatches(
      page,
      './sprites/monsters/slime-battle.png',
      battleSpritePixelOrigin(page, 'enemy', 96, 91),
    ),
  ).toBeGreaterThan(100);
  await page.getByRole('button', { name: 'Return to map' }).tap();
  expect(await mapMismatches(page, 'slime', position)).toBeGreaterThan(40);
  await page.reload();
  await page.getByRole('button', { name: 'Resume', exact: true }).tap();
  expect(await mapMismatches(page, 'slime', position)).toBeGreaterThan(40);
});

test('the defeat stage keeps the sprite of the monster that won', async ({ page }) => {
  await seed(page, {
    ...checkpoint,
    wave: 8,
    world: worldWithMonsters(families.Bug),
    hp: 1,
    position: { x: 6, y: 6 },
  });
  await steps(page, 'left');
  await attack(page, [...Array(14).fill(8), ...Array(4).fill(1)]);
  await expect(page.getByRole('heading', { name: 'Defeated', exact: true })).toBeVisible();
  await expect(page.locator('#canvas canvas')).not.toHaveAttribute('data-motion', /.+/);
  await expectBattleMonster(page, 'mantis');
});
