import { expect, test } from '@playwright/test';
import type { BiomeId } from '../src/game/biomes';
import { checkpoint, seed, steps } from './helpers';
import { mapSpriteOrigin, spritePixelMismatches } from './sprite-pixels';

const biomes: BiomeId[] = ['swamp', 'grass', 'desert', 'badlands', 'cave', 'dungeon', 'crypt', 'forest'];

for (const tileset of biomes.slice(0, -1)) {
  test(`${tileset} renders saved tile codes and keeps terrain collision`, async ({ page }) => {
    const order = [tileset, ...biomes.filter(id => id !== tileset)];
    const tiles = [...checkpoint.world.tiles];
    tiles[5] = tiles[5].slice(0, 5) + '46' + tiles[5].slice(7);
    tiles[6] = tiles[6].slice(0, 4) + '32' + tiles[6].slice(6);
    const world = { ...checkpoint.world, tileset, tiles,
      encounters: checkpoint.world.encounters.map((entry, i) => ({ ...entry, species: (['thug','warg','slime'] as const)[i] })),
    };
    await seed(page, { ...checkpoint, world, wave: 2, position: { x: 5, y: 6 },
      biomeRotation: { order, index: 0, blockStartWave: 2 },
    });
    for (const [frame, x, y] of [[3,4,6], [4,5,5], [6,6,5], [0,6,6]]) {
      const origin = await mapSpriteOrigin(page, { x, y });
      expect(await spritePixelMismatches(page, `./sprites/terrain/${tileset}.png`, origin, frame)).toBe(0);
    }
    await steps(page, 'up');
    await expect(page.getByLabel('Position')).toHaveText('5, 6');
    await steps(page, 'right');
    await steps(page, 'up');
    await expect(page.getByLabel('Position')).toHaveText('6, 6');
    await page.setViewportSize({ width: 844, height: 390 });
    await steps(page, 'right', 2);
    await expect(page.locator('#canvas')).toHaveAttribute('aria-description', 'World columns 2–11, rows 0–9.');
  });
}
