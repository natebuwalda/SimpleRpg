import { expect, test } from 'vitest';
import { generateForest, generateTerrain } from '../src/game/forest';
import { BIOME_IDS } from '../src/game/biomes';
import { hasInteriorThroughTrail, planTrails, TRAIL_FAMILIES, trailTiles } from '../src/game/trail-layouts';
import { generateWorld } from '../src/game/world';
import { isReachableLayout, isValidLayout, isWalkable } from '../src/game/terrain';
import type { Position, WorldGeometry } from '../src/game/types';

function branch(points: Position[], extra: Position[] = []): WorldGeometry {
  const room = Array.from({ length: 9 }, (_, i) => ({ x: 3 + (i % 3), y: 3 + Math.floor(i / 3) }));
  const open = new Set([...room, ...points, ...extra].map(({ x, y }) => y * 20 + x));
  return {
    tileset: 'forest',
    width: 20,
    height: 20,
    spawn: { x: 4, y: 4 },
    tiles: Array.from({ length: 20 }, (_, y) =>
      Array.from({ length: 20 }, (_, x) => (open.has(y * 20 + x) ? '0' : '4')).join(''),
    ),
  };
}

test('a four-step branch is valid while a five-step empty branch needs an encounter', () => {
  const straight = Array.from({ length: 5 }, (_, i) => ({ x: 6 + i, y: 4 }));
  expect(isValidLayout(branch(straight.slice(0, 4)), [])).toBe(true);
  expect(isValidLayout(branch(straight), [])).toBe(false);
  expect(isValidLayout(branch(straight), [{ x: 5, y: 4 }])).toBe(false);
  expect(isValidLayout(branch(straight), [{ x: 8, y: 4 }])).toBe(true);
  const bent = [
    { x: 6, y: 4 },
    { x: 7, y: 4 },
    { x: 8, y: 4 },
    { x: 8, y: 5 },
    { x: 8, y: 6 },
  ];
  expect(isValidLayout(branch(bent.slice(0, 4)), [])).toBe(true);
  expect(isValidLayout(branch(bent), [])).toBe(false);
  expect(isValidLayout(branch(bent), [{ x: 8, y: 6 }])).toBe(true);
});

test('layout validation rejects diagonal access, disconnected ground, borders and malformed dimensions', () => {
  const world = branch([]);
  expect(isReachableLayout(world, [])).toBe(true);
  expect(isValidLayout(branch([], [{ x: 6, y: 6 }]), [])).toBe(false);
  expect(
    isValidLayout(
      branch(
        [],
        [
          { x: 15, y: 15 },
          { x: 15, y: 16 },
        ],
      ),
      [],
    ),
  ).toBe(false);
  expect(isValidLayout(branch([], [{ x: 2, y: 3 }]), [])).toBe(false);
  expect(isValidLayout({ ...world, spawn: { x: 10, y: 10 } }, [])).toBe(false);
  expect(isValidLayout({ ...world, tiles: world.tiles.slice(0, 19) }, [])).toBe(false);
  expect(isValidLayout({ ...world, tiles: ['x'.repeat(20), ...world.tiles.slice(1)] }, [])).toBe(false);
  expect(isValidLayout({ ...world, tiles: ['4'.repeat(19), ...world.tiles.slice(1)] }, [])).toBe(false);
  expect(isValidLayout(world, [{ x: 10, y: 10 }])).toBe(false);
});

test('only floor and trail codes permit movement', () => {
  const world = branch([]);
  world.tiles[10] = '44445670123444444444';
  expect(Array.from({ length: 8 }, (_, i) => isWalkable(world, { x: i + 4, y: 10 }))).toEqual([
    false,
    false,
    false,
    true,
    true,
    true,
    true,
    false,
  ]);
  expect(isWalkable(world, { x: -1, y: 10 })).toBe(false);
  expect(isWalkable(world, { x: 7.5, y: 10 })).toBe(false);
});

const mask = (world: WorldGeometry) => world.tiles.join('').replace(/[0-3]/g, '0').replace(/[4-7]/g, '4');
test('seeded forests have safe, varied layouts and rectangular bounds', () => {
  const masks = new Set<string>();
  for (let seed = 1; seed <= 96; seed++) {
    let next = seed;
    const rng = () => (next = (Math.imul(next, 1664525) + 1013904223) >>> 0) / 2 ** 32;
    const world = generateWorld(rng);
    const positions = world.encounters.map((entry) => entry.position);
    expect(new Set(positions.map(({ x, y }) => `${x},${y}`)).size).toBe(3);
    expect(positions).not.toContainEqual(world.spawn);
    masks.add(mask(world));
    expect(isReachableLayout(world, positions)).toBe(true);
    expect(hasInteriorThroughTrail(world)).toBe(true);
    expect(world.tiles.join('')).toMatch(/[01]/);
    expect(world.tiles.join('')).toMatch(/[23]/);
    expect(world.tiles.join('')).toMatch(/[45]/);
    expect(world.tiles.join('')).toMatch(/[67]/);
    expect(isWalkable(world, world.spawn)).toBe(true);
    let openTiles = 0;
    let edges = 0;
    for (let y = 0; y < world.height; y++)
      for (let x = 0; x < world.width; x++) {
        if (!isWalkable(world, { x, y })) continue;
        openTiles++;
        edges += Number(isWalkable(world, { x: x + 1, y })) + Number(isWalkable(world, { x, y: y + 1 }));
      }
    // A connected cardinal graph has a cycle when it has at least as many edges as vertices.
    expect(edges).toBeGreaterThanOrEqual(openTiles);
  }
  expect(masks.size).toBeGreaterThan(50);
  for (const [w, h, width, height] of [
    [0, 0, 20, 20],
    [0, 0.999, 20, 40],
    [0.999, 0, 40, 20],
    [0.999, 0.999, 40, 40],
  ]) {
    const draws = [w, h];
    const world = generateForest(() => draws.shift() ?? 0);
    expect(world).toMatchObject({ width, height });
    expect(isReachableLayout(world, [])).toBe(true);
  }
});

test('repeated draws still yield a valid different map for Find', () => {
  let previous = generateForest(() => 0);
  for (let wave = 2; wave <= 6; wave++) {
    const world = generateForest(() => 0, previous);
    expect(isReachableLayout(world, [])).toBe(true);
    expect(mask(world)).not.toBe(mask(previous));
    previous = world;
  }
});

test('every biome can generate each shape and vary its interior at the same map size', () => {
  for (const tileset of BIOME_IDS) {
    const masks = new Set<string>();
    for (const [index, family] of TRAIL_FAMILIES.entries()) {
      for (const variant of [0, 0.999]) {
        const draws = [0.3, 0.6, (index + 0.5) / TRAIL_FAMILIES.length];
        const world = generateTerrain(tileset, () => draws.shift() ?? variant);
        const planned = planTrails(family, world.width, world.height, () => variant);
        expect(world.spawn).toEqual(planned.spawn);
        expect(world.tileset).toBe(tileset);
        expect(trailTiles(planned.trails[0]).every(({ x, y }) => /^[23]$/.test(world.tiles[y][x]))).toBe(
          true,
        );
        expect(hasInteriorThroughTrail(world)).toBe(true);
        expect(isReachableLayout(world, [])).toBe(true);
        masks.add(mask(world));
      }
    }
    expect(masks.size).toBe(6);
  }
});

test('fallbacks are distinct validated maps on every supported rectangle', () => {
  for (let width = 20; width <= 40; width++)
    for (let height = 20; height <= 40; height++) {
      const draw = () => {
        const values = [(width - 20 + 0.1) / 21, (height - 20 + 0.1) / 21];
        return () => values.shift() ?? 0;
      };
      const first = generateTerrain('forest', draw());
      const second = generateTerrain('cave', draw(), first);
      expect(second).toMatchObject({ width, height });
      expect(mask(second)).not.toBe(mask(first));
      expect(hasInteriorThroughTrail(first) && hasInteriorThroughTrail(second)).toBe(true);
      expect(isReachableLayout(first, []) && isReachableLayout(second, [])).toBe(true);
    }
});
