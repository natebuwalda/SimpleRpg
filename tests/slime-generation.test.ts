import { expect, it } from 'vitest';
import {
  placeMonsters,
  isWalkable,
  move,
  getLivingEncounterAt,
  getRemainingMonsterCount,
} from '../src/game/world';
import { makeWorld, makeCheckpoint } from './fixtures';
it('constant RNG terminates without duplicate positions', () => {
  expect(placeMonsters(makeWorld(), ['slime', 'slime', 'slime'], [], [], () => 0)).toEqual([
    {
      id: 'slime-1',
      rarity: 'common' as const,
      affixes: [],
      species: 'slime' as const,
      position: { x: 4, y: 3 },
    },
    {
      id: 'slime-2',
      rarity: 'common' as const,
      affixes: [],
      species: 'slime' as const,
      position: { x: 5, y: 3 },
    },
    {
      id: 'slime-3',
      rarity: 'common' as const,
      affixes: [],
      species: 'slime' as const,
      position: { x: 6, y: 3 },
    },
  ]);
  expect(placeMonsters(makeWorld(), ['slime', 'slime', 'slime'], [], [], () => 0.999999)).toEqual([
    {
      id: 'slime-1',
      rarity: 'common' as const,
      affixes: [],
      species: 'slime' as const,
      position: { x: 16, y: 16 },
    },
    {
      id: 'slime-2',
      rarity: 'common' as const,
      affixes: [],
      species: 'slime' as const,
      position: { x: 15, y: 16 },
    },
    {
      id: 'slime-3',
      rarity: 'common' as const,
      affixes: [],
      species: 'slime' as const,
      position: { x: 14, y: 16 },
    },
  ]);
});
it('preserves old placements and excludes the hero and start', () => {
  expect(
    placeMonsters(
      makeWorld(),
      ['slime', 'slime', 'slime'],
      [
        {
          id: 'slime-1',
          rarity: 'common' as const,
          affixes: [],
          species: 'slime' as const,
          position: { x: 4, y: 3 },
        },
      ],
      [{ x: 5, y: 3 }],
      () => 0,
    ),
  ).toEqual([
    {
      id: 'slime-1',
      rarity: 'common' as const,
      affixes: [],
      species: 'slime' as const,
      position: { x: 4, y: 3 },
    },
    {
      id: 'slime-2',
      rarity: 'common' as const,
      affixes: [],
      species: 'slime' as const,
      position: { x: 6, y: 3 },
    },
    {
      id: 'slime-3',
      rarity: 'common' as const,
      affixes: [],
      species: 'slime' as const,
      position: { x: 7, y: 3 },
    },
  ]);
  expect(() => placeMonsters(makeWorld(7, 7), ['slime', 'slime', 'slime'], [], [], () => 0)).toThrow(
    RangeError,
  );
});
it.each([
  [20, 20],
  [20, 40],
  [40, 20],
  [40, 40],
])('placements are traversable and reachable in %sx%s', (width, height) => {
  const geometry = makeWorld(width, height);
  const positions = placeMonsters(geometry, ['slime', 'slime', 'slime'], [], [], () => 0.5);
  const seen = new Set<string>(),
    queue = [{ x: 3, y: 3 }];
  while (queue.length) {
    const p = queue.shift()!,
      key = `${p.x},${p.y}`;
    if (seen.has(key)) continue;
    seen.add(key);
    for (const d of ['up', 'down', 'left', 'right'] as const) queue.push(move(geometry, p, d));
  }
  expect(new Set(positions.map((s) => s.id)).size).toBe(3);
  expect(new Set(positions.map((s) => `${s.position.x},${s.position.y}`)).size).toBe(3);
  for (const s of positions) {
    expect(isWalkable(geometry, s.position)).toBe(true);
    expect(s.position).not.toEqual({ x: 3, y: 3 });
    expect(seen.has(`${s.position.x},${s.position.y}`)).toBe(true);
  }
});
it('looks up and counts living encounters independently', () => {
  const cp = makeCheckpoint();
  expect(getLivingEncounterAt(cp, { x: 8, y: 8 })?.id).toBe('slime-2');
  expect(getRemainingMonsterCount(cp)).toBe(3);
  const partial = { ...cp, completedEncounterIds: ['slime-2' as const] };
  expect(getLivingEncounterAt(partial, { x: 8, y: 8 })).toBeNull();
  expect(getRemainingMonsterCount(partial)).toBe(2);
});
