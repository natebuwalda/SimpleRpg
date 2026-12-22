import { expect, test } from '@playwright/test';
import type { BiomeId } from '../src/game/biomes';
import { checkpoint, readCheckpoint, seed, steps, worldWithSpecies } from './helpers';
import { captureStage, mapSpriteOrigin, spritePixelMismatches } from './sprite-pixels';

const biomes: BiomeId[] = ['swamp', 'grass', 'desert', 'badlands', 'cave', 'dungeon', 'crypt', 'forest'];

for (const tileset of biomes.slice(0, -1)) {
  test(`${tileset} renders saved tile codes and keeps terrain collision`, async ({ page }) => {
    const order = [tileset, ...biomes.filter((id) => id !== tileset)];
    const tiles = [...checkpoint.world.tiles];
    tiles[5] = tiles[5].slice(0, 5) + '46' + tiles[5].slice(7);
    tiles[6] = tiles[6].slice(0, 4) + '32' + tiles[6].slice(6);
    const world = {
      ...checkpoint.world,
      tileset,
      tiles,
      encounters: checkpoint.world.encounters.map((entry, i) => ({
        ...entry,
        species: (['thug', 'warg', 'slime'] as const)[i],
      })),
    };
    await seed(page, {
      ...checkpoint,
      world,
      wave: 2,
      earlyBlackMarketWave: null,
      position: { x: 5, y: 6 },
      biomeRotation: { order, index: 0, blockStartWave: 2 },
    });
    await expect(
      page.getByRole('img', { name: `${tileset[0].toUpperCase() + tileset.slice(1)} overworld` }),
    ).toBeVisible();
    for (const [frame, x, y] of [
      [3, 4, 6],
      [4, 5, 5],
      [6, 6, 5],
      [0, 6, 6],
    ]) {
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
    await expect(page.locator('#canvas')).toHaveAttribute(
      'aria-description',
      'World columns 2–11, rows 0–9.',
    );
  });
}

test('production does not offer or dispatch an early biome switch', async ({ page }) => {
  const world = {
    ...worldWithSpecies(checkpoint.world, ['thug', 'warg', 'slime']),
    tileset: 'swamp' as const,
  };
  const cleared = {
    ...checkpoint,
    wave: 2,
    earlyBlackMarketWave: null,
    world,
    completedEncounterIds: world.encounters.map((entry) => entry.id),
    biomeRotation: { order: biomes, index: 0, blockStartWave: 2 },
  };
  await seed(page, cleared);
  await expect(page.getByRole('button', { name: 'Skip to next biome' })).toHaveCount(0);
  await page.locator('#screen').evaluate((screen) => {
    const button = document.createElement('button');
    button.dataset.action = 'findInNextBiome';
    screen.append(button);
    button.click();
  });
  await expect(page.locator('#screen')).toHaveAttribute('aria-busy', 'false');
  expect(await readCheckpoint(page)).toEqual(cleared);
  const find = page.getByRole('button', { name: 'Find more monsters' });
  await page.evaluate(async () => {
    await new Promise<void>((resolve) => {
      void navigator.locks.request(
        'simple-rpg.save',
        () =>
          new Promise<void>((release) => {
            Object.assign(window, { releaseBiomeTestLock: release });
            resolve();
          }),
      );
    });
  });
  await find.click();
  try {
    await expect(find).toBeDisabled();
  } finally {
    await page.evaluate(() =>
      (window as Window & { releaseBiomeTestLock?: () => void }).releaseBiomeTestLock!(),
    );
  }
  await expect(page.getByLabel('Current wave')).toHaveText('Wave 3');
  await expect(page.getByRole('button', { name: 'Move up' })).toBeFocused();
  expect((await readCheckpoint(page)).world.tileset).toBe('swamp');
});

for (const tileset of biomes) {
  test(`common monsters have dark outlines, light rims and ground shadows on ${tileset} terrain`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const world = worldWithSpecies(checkpoint.world, ['zombie', 'thug', 'slime']);
    world.tileset = tileset;
    const positions = [
      { x: 6, y: 7 },
      { x: 5, y: 7 },
      { x: 7, y: 6 },
    ];
    world.encounters = world.encounters.map((entry, index) => ({ ...entry, position: positions[index]! }));
    world.tiles = world.tiles.map((row, y) => (y === 7 ? row.slice(0, 5) + '02' + row.slice(7) : row));
    await seed(page, {
      ...checkpoint,
      world,
      wave: 2,
      earlyBlackMarketWave: null,
      position: { x: 6, y: 6 },
      biomeRotation: { order: biomes, index: biomes.indexOf(tileset), blockStartWave: 2 },
    });
    const origins = await Promise.all(positions.map((position) => mapSpriteOrigin(page, position)));
    const { shot, width, height } = await captureStage(page);
    const markers = await page.evaluate(
      async ({ shot, width, height, origins }) => {
        const image = new Image();
        image.src = 'data:image/png;base64,' + shot;
        await image.decode();
        const ctx = new OffscreenCanvas(width, height).getContext('2d')!;
        ctx.drawImage(image, 0, 0);
        return origins.map(({ x, y }) => {
          const { data } = ctx.getImageData(x, y, 32, 32);
          const rows = new Set<number>();
          const columns = new Set<number>();
          let shadow = 0;
          let darkEdge = 0;
          for (let pixel = 0; pixel < 1024; pixel++) {
            const i = pixel * 4;
            if (data[i] === 16 && data[i + 1] === 12 && data[i + 2] === 19) darkEdge++;
            if (pixel >= 24 * 32 && data[i] === 25 && data[i + 1] === 44 && data[i + 2] === 43) shadow++;
            if (data[i] === 255 && data[i + 1] === 230 && data[i + 2] === 172) {
              rows.add(Math.floor(pixel / 32));
              columns.add(pixel % 32);
            }
          }
          return { rows: rows.size, columns: columns.size, darkEdge, shadow };
        });
      },
      { shot, width, height, origins },
    );
    for (const marker of markers) {
      expect(marker.darkEdge).toBeGreaterThan(28);
      expect(marker.shadow).toBeGreaterThan(0);
    }
    for (const marker of markers.slice(0, 2)) expect(marker.rows).toBeGreaterThanOrEqual(28);
    expect(markers[2]?.columns).toBeGreaterThanOrEqual(28);
  });
}
