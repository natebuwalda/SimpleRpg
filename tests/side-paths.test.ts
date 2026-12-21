import { expect, test } from 'vitest';
import { iteration20World } from '../e2e/iteration20-world';
import { carveSidePaths } from '../src/game/side-paths';
import { isReachableLayout, isValidLayout, isWalkable, STEP_OFFSETS } from '../src/game/terrain';
import { hasInteriorThroughTrail, planTrails, TRAIL_FAMILIES, trailTiles } from '../src/game/trail-layouts';
import type { Position, WorldGeometry } from '../src/game/types';
import { placeMonsters } from '../src/game/world';

const directions = Object.values(STEP_OFFSETS);
const key = ({ x, y }: Position) => `${x},${y}`;
const adjacent = ({ x, y }: Position) => directions.map((step) => ({ x: x + step.x, y: y + step.y }));
const pointGrid = (world: WorldGeometry) =>
  Array.from({ length: world.height * world.width }, (_, index) => ({
    x: index % world.width,
    y: Math.floor(index / world.width),
  }));

function branches(before: WorldGeometry, after: WorldGeometry) {
  const unvisited = new Map(
    pointGrid(after)
      .filter((tile) => isWalkable(after, tile) && !isWalkable(before, tile))
      .map((tile) => [key(tile), tile]),
  );
  const components: Position[][] = [];
  for (const [id, start] of unvisited) {
    const tiles = [start];
    unvisited.delete(id);
    for (const tile of tiles)
      for (const neighbor of adjacent(tile)) {
        if (unvisited.delete(key(neighbor))) tiles.push(neighbor);
      }
    components.push(tiles);
  }
  return components;
}

test('seeded carving produces linked, varied corridors and rooms and leaves every original tile intact', () => {
  const counts = new Set<number>(),
    lengths = new Set<number>(),
    features = new Set<string>();
  for (let seed = 1; seed <= 80; seed++) {
    let state = seed * 10_001;
    const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 2 ** 32;
    const base = iteration20World;
    const carved = carveSidePaths(base, random);
    expect(carved.spawn).toEqual(base.spawn);
    expect(isReachableLayout(carved, [])).toBe(true);
    for (const tile of pointGrid(base).filter((tile) => isWalkable(base, tile)))
      expect(carved.tiles[tile.y][tile.x]).toBe(base.tiles[tile.y][tile.x]);
    const additions = branches(base, carved);
    expect(additions.length).toBeLessThanOrEqual(3);
    counts.add(additions.length);
    for (const branch of additions) {
      expect(branch.flatMap(adjacent).filter((tile) => isWalkable(base, tile))).toHaveLength(1);
      const room = branch.filter(({ x, y }) => /^[01]$/.test(carved.tiles[y][x]));
      const corridor = branch.filter((tile) => !room.includes(tile));
      lengths.add(corridor.length);
      expect(corridor.length).toBeGreaterThanOrEqual(3);
      expect(corridor.length).toBeLessThanOrEqual(9);
      if (new Set(corridor.map((p) => p.x)).size > 1 && new Set(corridor.map((p) => p.y)).size > 1)
        features.add('bend');
      if (!room.length && corridor.length > 4) features.add('long empty');
      if (room.length) {
        features.add('room');
        expect(room).toHaveLength(9);
        expect(new Set(room.map((p) => p.x)).size).toBe(3);
        expect(new Set(room.map((p) => p.y)).size).toBe(3);
        const roomKeys = new Set(room.map(key));
        expect(
          room.flatMap(adjacent).filter((tile) => !roomKeys.has(key(tile)) && isWalkable(carved, tile)),
        ).toHaveLength(1);
        const candidates = pointGrid(carved).filter(
          (tile) => isWalkable(carved, tile) && key(tile) !== key(carved.spawn),
        );
        for (const tile of [room[0], corridor[0]]) {
          const pick = candidates.findIndex((candidate) => key(candidate) === key(tile));
          expect(
            placeMonsters(
              carved,
              ['slime', 'slime', 'slime'],
              [],
              [],
              () => (pick + 0.1) / candidates.length,
            )[0].position,
          ).toEqual(tile);
        }
      }
    }
  }
  expect(counts.size).toBeGreaterThan(1);
  expect(lengths.size).toBeGreaterThan(3);
  expect(features).toEqual(new Set(['bend', 'long empty', 'room']));
});

test('carving terminates when the border leaves no space for new paths', () => {
  const world: WorldGeometry = {
    tileset: 'cave',
    width: 20,
    height: 20,
    spawn: { x: 3, y: 3 },
    tiles: Array.from({ length: 20 }, (_, y) =>
      y < 3 || y >= 17 ? '4'.repeat(20) : '444' + '2'.repeat(14) + '444',
    ),
  };
  expect(carveSidePaths(world, () => 0.999)).toEqual(world);
  expect(isValidLayout(world, [])).toBe(true);
});

test('carving retains a corridor when the room roll would extend into the border', () => {
  const world: WorldGeometry = {
    tileset: 'forest',
    width: 20,
    height: 20,
    spawn: { x: 6, y: 7 },
    tiles: Array.from({ length: 20 }, (_, y) => (y === 7 ? '444' + '2'.repeat(14) + '444' : '4'.repeat(20))),
  };
  const carved = carveSidePaths(world, () => 0);
  expect(branches(world, carved)).toEqual([
    [
      { x: 3, y: 4 },
      { x: 3, y: 5 },
      { x: 3, y: 6 },
    ],
  ]);
  expect(carved.tiles.slice(4, 7).map((row) => row[3])).toEqual(['3', '3', '3']);
  expect(carved.tiles[3]).toBe('4'.repeat(20));
});

test.each(TRAIL_FAMILIES)('%s bases gain single-entrance side paths on rectangular maps', (family) => {
  for (const [width, height] of [
    [20, 40],
    [40, 20],
    [40, 40],
  ]) {
    const { spawn, trails, clearings } = planTrails(family, width, height, () => 0.43);
    const tiles = Array.from({ length: height }, () => Array<string>(width).fill('4'));
    for (const { center, radiusX, radiusY } of clearings)
      for (let y = center.y - radiusY; y <= center.y + radiusY; y++)
        for (let x = center.x - radiusX; x <= center.x + radiusX; x++) tiles[y][x] = '0';
    for (const trail of trails) for (const { x, y } of trailTiles(trail)) tiles[y][x] = '2';
    const world: WorldGeometry = {
      tileset: 'forest',
      width,
      height,
      spawn,
      tiles: tiles.map((row) => row.join('')),
    };
    const carved = carveSidePaths(world, () => 0.37);
    const added = branches(world, carved);
    expect(added.length).toBeGreaterThan(0);
    expect(added.length).toBeLessThanOrEqual(3);
    expect(isValidLayout(world, []) && isReachableLayout(carved, []) && hasInteriorThroughTrail(carved)).toBe(
      true,
    );
    for (const branch of added)
      expect(branch.flatMap(adjacent).filter((tile) => isWalkable(world, tile))).toHaveLength(1);
  }
});
