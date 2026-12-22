import { expect, test } from 'vitest';
import { BIOME_IDS } from '../src/game/biomes';
import { generateTerrainWithShops } from '../src/game/forest';
import { canReachShop, placeShops } from '../src/game/shop-placement';
import { carveSidePathsWithTerminals } from '../src/game/side-paths';
import { isReachableLayout, isWalkable } from '../src/game/terrain';
import { placeMonsters } from '../src/game/world';
import type { WorldGeometry } from '../src/game/types';

const all = ['general', 'traveling', 'black-market'] as const;
const seeded = (seed: number) => () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
};

test('placement uses the starting clearing, junctions and terminal room, and requires cardinal proximity', () => {
  const { world, shops } = generateTerrainWithShops('forest', () => 0, all);
  const { general, traveling, 'black-market': market } = shops;
  expect(general).toBeDefined();
  expect(canReachShop(world.spawn, { position: general! })).toBe(true);
  expect(traveling).toBeDefined();
  expect(market).toBeDefined();
  const placements = placeShops(world.spawn, [{ x: 8, y: 8 }], [{ x: 9, y: 10 }], [market!], all);
  expect(placements).toEqual({ general: { x: 8, y: 8 }, traveling: { x: 9, y: 10 }, 'black-market': market });
  const merchant = { position: { x: 8, y: 8 } };
  expect(canReachShop({ x: 9, y: 9 }, merchant)).toBe(false);
  expect(canReachShop({ x: 8, y: 8 }, merchant)).toBe(true);
});

test('a short unroomed fallback spur keeps the guaranteed market reachable', () => {
  const world: WorldGeometry = {
    tileset: 'forest',
    width: 20,
    height: 20,
    spawn: { x: 4, y: 4 },
    tiles: Array.from({ length: 20 }, (_, y) =>
      Array.from({ length: 20 }, (_, x) => (y === 4 && x >= 4 && x < 16 ? '2' : '4')).join(''),
    ),
  };
  const expanded = carveSidePathsWithTerminals(world, () => 0, 'required');
  expect(expanded.terminals).toHaveLength(1);
  const [tip] = expanded.terminals;
  expect(expanded.world.tiles[tip.y][tip.x]).toBe('2');
  expect(isReachableLayout(expanded.world, [tip])).toBe(true);
  expect(isWalkable(world, tip)).toBe(false);
});

test('merchants coexist across biomes without blocking or sharing tiles with monsters', () => {
  for (const biome of BIOME_IDS)
    for (let i = 1; i <= 16; i++) {
      const rng = seeded(i * 2821);
      const { world, shops } = generateTerrainWithShops(biome, rng, all);
      const positions = all.map((kind) => shops[kind]!);
      expect(positions.every((position) => position && isWalkable(world, position))).toBe(true);
      const monsters = placeMonsters(world, ['slime', 'slime', 'slime'], [], positions, rng);
      const occupied = [world.spawn, ...positions, ...monsters.map((monster) => monster.position)];
      expect(new Set(occupied.map(({ x, y }) => `${x},${y}`)).size).toBe(7);
      expect(isReachableLayout(world, occupied)).toBe(true);
    }
});
