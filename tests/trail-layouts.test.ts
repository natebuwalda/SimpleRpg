import { expect, test } from 'vitest';
import { hasInteriorThroughTrail, planTrails, TRAIL_FAMILIES, trailTiles } from '../src/game/trail-layouts';
import { isValidLayout, MAP_BORDER, STEP_OFFSETS } from '../src/game/terrain';
import type { Position, WorldGeometry } from '../src/game/types';

function grid(
  width: number,
  height: number,
  spawn: Position,
  trails: readonly Position[][],
  clearings: ReturnType<typeof planTrails>['clearings'] = [],
): WorldGeometry {
  const tiles = Array.from({ length: height }, () => Array<string>(width).fill('4'));
  for (const { center, radiusX, radiusY } of clearings) {
    for (let y = center.y - radiusY; y <= center.y + radiusY; y++)
      for (let x = center.x - radiusX; x <= center.x + radiusX; x++) tiles[y][x] = '0';
  }
  for (const trail of trails) for (const { x, y } of trailTiles(trail)) tiles[y][x] = '2';
  return { tileset: 'forest', width, height, spawn, tiles: tiles.map((row) => row.join('')) };
}

function distance(world: WorldGeometry, start: Position, end: Position, removed?: Position): number {
  const queue = [{ ...start, steps: 0 }];
  const seen = new Set([`${start.x},${start.y}`]);
  for (const { x, y, steps } of queue) {
    if (x === end.x && y === end.y) return steps;
    for (const offset of Object.values(STEP_OFFSETS)) {
      const next = { x: x + offset.x, y: y + offset.y };
      const key = `${next.x},${next.y}`;
      if (
        (next.x === removed?.x && next.y === removed.y) ||
        !/^[0-3]$/.test(world.tiles[next.y]?.[next.x] ?? '') ||
        seen.has(key)
      )
        continue;
      seen.add(key);
      queue.push({ ...next, steps: steps + 1 });
    }
  }
  return Infinity;
}

test('rasterizes cardinal waypoints once at each joint and rejects diagonal segments', () => {
  expect(
    trailTiles([
      { x: 2, y: 1 },
      { x: 2, y: 1 },
      { x: 0, y: 1 },
      { x: 0, y: 2 },
    ]),
  ).toEqual([
    { x: 2, y: 1 },
    { x: 1, y: 1 },
    { x: 0, y: 1 },
    { x: 0, y: 2 },
  ]);
  expect(() =>
    trailTiles([
      { x: 0, y: 0 },
      { x: 1, y: 1 },
    ]),
  ).toThrow(RangeError);
});

test('only a trail connecting two outside entrances qualifies as a central through-route', () => {
  const start = { x: 5, y: 9 };
  expect(hasInteriorThroughTrail(grid(20, 20, start, [[start, { x: 14, y: 9 }]]))).toBe(true);
  expect(hasInteriorThroughTrail(grid(20, 20, start, [[start, { x: 10, y: 9 }]]))).toBe(false);
  const cornerSpur = [
    [
      { x: 6, y: 7 },
      { x: 9, y: 7 },
    ],
    [
      { x: 7, y: 6 },
      { x: 7, y: 7 },
    ],
  ];
  expect(hasInteriorThroughTrail(grid(20, 20, start, cornerSpur))).toBe(false);
  expect(
    hasInteriorThroughTrail(grid(20, 20, start, [], [{ center: { x: 9, y: 9 }, radiusX: 4, radiusY: 4 }])),
  ).toBe(false);
});

test.each([
  [20, 20],
  [20, 40],
  [40, 20],
  [40, 40],
])('all trail families work on %s×%s', (width, height) => {
  for (const family of TRAIL_FAMILIES)
    for (const draw of [0, 0.999]) {
      const { spawn, clearings, trails } = planTrails(family, width, height, () => draw);
      expect(clearings.some((room) => room.center.x === spawn.x && room.center.y === spawn.y)).toBe(true);
      for (const { center, radiusX, radiusY } of clearings) {
        expect(center.x - radiusX).toBeGreaterThanOrEqual(MAP_BORDER);
        expect(center.y - radiusY).toBeGreaterThanOrEqual(MAP_BORDER);
        expect(center.x + radiusX).toBeLessThan(width - MAP_BORDER);
        expect(center.y + radiusY).toBeLessThan(height - MAP_BORDER);
      }
      const world = grid(width, height, spawn, trails, clearings);
      expect(isValidLayout(world, []), family).toBe(true);
      expect(hasInteriorThroughTrail(world), family).toBe(true);
      const last = trails.at(-1)!;
      if (family === 'cross') {
        const hub = clearings.find(({ center: { x, y } }) =>
          Object.values(STEP_OFFSETS).every((step) => world.tiles[y + step.y][x + step.x] === '2'),
        )!;
        expect(hub).toBeDefined();
        const offHub = {
          ...world,
          tiles: world.tiles.map((row, y) => {
            if (Math.abs(y - hub.center.y) > hub.radiusY) return row;
            return (
              row.slice(0, hub.center.x - hub.radiusX) +
              '4'.repeat(2 * hub.radiusX + 1) +
              row.slice(hub.center.x + hub.radiusX + 1)
            );
          }),
        };
        const ends = trails.slice(0, 2).flat();
        expect(
          ends.every((end) => ends.some((other) => other !== end && distance(offHub, end, other) < Infinity)),
        ).toBe(true);
      } else {
        const outer = grid(width, height, spawn, trails.slice(0, -1), clearings);
        expect(distance(world, last[0], last.at(-1)!)).toBeLessThan(distance(outer, last[0], last.at(-1)!));
        if (family === 'spiral') {
          const approach = trailTiles(trails[0]);
          for (let i = 0; i < approach.length; i++) {
            for (const other of approach.slice(i + 2)) {
              expect(Math.abs(other.x - approach[i].x) + Math.abs(other.y - approach[i].y)).toBeGreaterThan(
                1,
              );
            }
          }
          const middle = trails[0].at(-2)!;
          expect(distance(outer, last[0], spawn, middle)).toBe(Infinity);
          expect(distance(world, last[0], spawn, middle)).toBeLessThan(Infinity);
        }
      }
    }
});

test.each(TRAIL_FAMILIES)('%s preserves the random stream for subsequent map generation', (family) => {
  let draws = 0;
  planTrails(family, 32, 32, () => {
    draws++;
    return 0.25;
  });
  expect(draws).toBe({ cross: 7, 'offset-loop': 6, spiral: 10 }[family]);
});
