import { expect, test } from 'vitest';
import { BIOME_IDS } from '../src/game/biomes';
import { nextBiome, restartBiomeRotation, type BiomeRotation } from '../src/game/biome-rotation';
import { generateTerrain } from '../src/game/forest';
import { isReachableLayout } from '../src/game/terrain';

const fixed = () => 0;

test('each of eight shuffled biomes lasts three waves before the rotation repeats', () => {
  let rotation: BiomeRotation | null = null;
  const tilesets = Array.from({ length: 25 }, (_, index) => {
    const next = nextBiome(index + 1, rotation, fixed);
    rotation = next.rotation;
    return next.tileset;
  });
  const entries = tilesets.filter((_, index) => index % 3 === 0).slice(0, 8);
  expect(new Set(entries)).toEqual(new Set(BIOME_IDS));
  expect(entries[0]).not.toBe('forest');
  expect(tilesets).toEqual([...entries.flatMap((id) => [id, id, id]), entries[0]]);
  expect(nextBiome(1, restartBiomeRotation(rotation), () => 0.9).tileset).toBe(entries[0]);
});

test('a Forest save joins the rotation at the next block boundary', () => {
  expect(nextBiome(3, null, fixed)).toEqual({ tileset: 'forest', rotation: null });
  const first = nextBiome(7, null, fixed);
  expect(first.rotation).toMatchObject({ index: 0, blockStartWave: 8 });
  expect(first.tileset).not.toBe('forest');
  expect(nextBiome(10, first.rotation, fixed).tileset).toBe(first.rotation?.order[1]);
  expect(nextBiome(1, null, fixed).rotation?.blockStartWave).toBe(2);
});

test('an early switch starts a fresh three-wave block and advances only one entry', () => {
  const { rotation } = nextBiome(1, null, fixed);
  const early = nextBiome(2, rotation, fixed, true);
  expect(early.rotation).toMatchObject({ index: 1, blockStartWave: 3 });
  expect(nextBiome(3, early.rotation, fixed).tileset).toBe(early.tileset);
  expect(nextBiome(4, early.rotation, fixed).tileset).toBe(early.tileset);
  expect(nextBiome(5, early.rotation, fixed).tileset).toBe(rotation?.order[2]);
  expect(nextBiome(4, rotation, fixed, true)).toEqual(nextBiome(4, rotation, fixed));
  expect(restartBiomeRotation(early.rotation)).toEqual({ ...rotation, index: 0, blockStartWave: 2 });
  expect(nextBiome(3, null, fixed, true).rotation).toMatchObject({ index: 0, blockStartWave: 4 });
});

test('all biomes share reachable rectangular terrain and changing art does not count as a new layout', () => {
  const mask = (rows: string[]) => rows.join('').replace(/[0-3]/g, '0').replace(/[4-7]/g, '4');
  let previous = generateTerrain('forest', fixed);
  for (const tileset of BIOME_IDS) {
    const world = generateTerrain(tileset, fixed, previous);
    expect(world.tileset).toBe(tileset);
    expect(isReachableLayout(world, [])).toBe(true);
    expect(mask(world.tiles)).not.toBe(mask(previous.tiles));
    previous = world;
    const dimensions = [0, 0.999];
    const rectangle = generateTerrain(tileset, () => dimensions.shift() ?? 0.9);
    expect(rectangle).toMatchObject({ width: 20, height: 40 });
    expect(isReachableLayout(rectangle, [])).toBe(true);
  }
});
