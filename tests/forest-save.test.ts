import { localRoster } from './local-roster';
import { projectAdventure } from '../src/game/roster';
import { currentRosterFixture } from './fixtures';
import { expect, test } from 'vitest';
import { parseCheckpoint } from '../src/game/save';
import { loadRoster } from '../src/infrastructure/roster-storage';
import { getSaveKeys } from '../src/game/save-keys';
import { World, createCheckpoint, generateWorld, restartCheckpoint } from '../src/game/world';
import { iteration20World } from '../e2e/iteration20-world';
import { hasInteriorThroughTrail } from '../src/game/trail-layouts';
import { transition } from '../src/game/session';
import type { WorldDefinition } from '../src/game/types';

const id = '00000000-0000-4000-8000-000000000001' as const;
const key = 'simple-rpg.save.v29';
const slot = (checkpoint = createCheckpoint(generateWorld(() => 0))) => ({
  id,
  revision: 1,
  status: 'active' as const,
  checkpoint,
});

test('pre-pilot saves are ignored and the two site keys are separate', () => {
  for (const base of ['/SimpleRpg/', '/SimpleRpg/acceptance/']) {
    const current = getSaveKeys(base).current;
    const reads: string[] = [];
    const old = current.replace(/\.v29$/, '.v15');
    const storage = {
      getItem(name: string) {
        reads.push(name);
        return name === old ? 'previous roster' : null;
      },
    };
    expect(current).toMatch(/\.save\.v29$/);
    expect(loadRoster(storage, current)).toMatchObject({
      status: 'empty',
      roster: { version: 29, slots: [] },
    });
    expect(reads).toEqual([current, ...getSaveKeys(base).previous.map((entry) => entry.key)]);
  }
  expect(getSaveKeys('/SimpleRpg/').current).not.toBe(getSaveKeys('/SimpleRpg/acceptance/').current);
});

test('Find changes world and spawn, and Restart and reload recover the exact appropriate maps', () => {
  const initial = createCheckpoint(generateWorld(() => 0));
  const found = new World({
    ...initial,
    completedEncounterIds: initial.world.encounters.map((e) => e.id),
  }).findMoreMonsters({ random: () => 0.99 });
  expect(found.world.tiles).not.toEqual(initial.world.tiles);
  expect(found).toMatchObject({ wave: 2, position: found.world.spawn, initialWorld: initial.world });
  expect(parseCheckpoint(JSON.stringify(found))).toEqual(found);
  const restarted = restartCheckpoint(found);
  expect(restarted).toMatchObject({
    wave: 1,
    world: initial.world,
    position: initial.world.spawn,
    completedEncounterIds: [],
  });
  expect(restarted.world).not.toBe(restarted.initialWorld);
  expect(
    parseCheckpoint(JSON.stringify({ ...found, initialWorld: { ...initial.world, tiles: [] } })),
  ).toBeNull();
  expect(parseCheckpoint(JSON.stringify({ ...found, world: { ...found.world, tiles: [] } }))).toBeNull();
});

test('failed and competing Find requests keep the prior durable map until exactly one succeeds', async () => {
  const checkpoint = createCheckpoint(generateWorld(() => 0));
  const cleared = { ...checkpoint, completedEncounterIds: checkpoint.world.encounters.map((e) => e.id) };
  const raw = JSON.stringify(currentRosterFixture({ version: 26, slots: [slot(cleared)] }));
  let value = raw;
  let writable = false;
  let queue = Promise.resolve();
  const store = localRoster({
    storage: {
      getItem: () => value,
      setItem: (_key, next) => {
        if (!writable) throw Error('quota');
        value = next;
      },
    },
    locks: {
      request<T>(_key: string, run: () => T | Promise<T>) {
        const next = queue.then(run);
        queue = next.then(() => undefined);
        return next;
      },
    },
    key,
    newWaveRandom: () => 0.99,
  });
  const find = { type: 'findMoreMonsters', id, expectedRevision: 1 } as const;
  const update = { type: 'update', awards: [], id, expectedRevision: 1, status: 'active' } as const;
  const otherWorld = generateWorld(() => 0.99);
  for (const replacement of [
    { ...cleared, initialWorld: generateWorld(() => 0.99) },
    { ...cleared, world: otherWorld, position: otherWorld.spawn },
  ]) {
    expect(parseCheckpoint(JSON.stringify(replacement))).toBeNull();
    expect((await store.transact({ ...update, checkpoint: replacement })).kind).toBe('invalid');
    expect(value).toBe(raw);
  }
  expect((await store.transact(find)).kind).toBe('write-failed');
  expect(value).toBe(raw);
  writable = true;
  expect(
    (await Promise.all([store.transact(find), store.transact(find)])).map((result) => result.kind),
  ).toEqual(['saved', 'stale']);
  const saved = store.read().roster?.slots[0];
  expect(saved?.revision).toBe(2);
  expect(projectAdventure(saved!)!).toMatchObject({
    wave: 2,
    progression: checkpoint.progression,
    initialWorld: checkpoint.world,
  });
  expect(projectAdventure(saved!)!.world.tiles).not.toEqual(checkpoint.world.tiles);
});

test('defeating a monster on a five-step branch leaves the saved map valid', () => {
  const world: WorldDefinition = {
    version: 6,
    tileset: 'forest',
    width: 20,
    height: 20,
    spawn: { x: 4, y: 4 },
    tiles: Array.from({ length: 20 }, (_, y) =>
      Array.from({ length: 20 }, (_, x) =>
        (x >= 3 && x <= 5 && y >= 3 && y <= 5) || (x >= 6 && x <= 10 && y === 4) ? '0' : '4',
      ).join(''),
    ),
    encounters: [
      { id: 'slime-1', rarity: 'common' as const, affixes: [], species: 'slime', position: { x: 10, y: 4 } },
      { id: 'slime-2', rarity: 'common' as const, affixes: [], species: 'slime', position: { x: 3, y: 3 } },
      { id: 'slime-3', rarity: 'common' as const, affixes: [], species: 'slime', position: { x: 3, y: 5 } },
    ],
  };
  const checkpoint = createCheckpoint(world);
  checkpoint.completedEncounterIds = ['slime-1'];
  checkpoint.position = { x: 10, y: 4 };
  expect(parseCheckpoint(JSON.stringify(checkpoint))).toEqual(checkpoint);
});

test('an Iteration 20 perimeter save resumes exactly and both Find modes use interior trails', () => {
  const old = createCheckpoint(iteration20World);
  expect(hasInteriorThroughTrail(old.world)).toBe(false);
  const restored = parseCheckpoint(JSON.stringify(old));
  expect(restored).toEqual(old);
  expect(transition({ kind: 'title' }, { type: 'continue', checkpoint: restored! })).toMatchObject({
    checkpoint: old,
  });
  const cleared = {
    ...restored!,
    completedEncounterIds: iteration20World.encounters.map((entry) => entry.id),
  };
  const wave2 = new World(cleared).findMoreMonsters({ random: () => 0 });
  expect(wave2.wave).toBe(2);
  expect(hasInteriorThroughTrail(wave2.world)).toBe(true);
  const cleared2 = { ...wave2, completedEncounterIds: wave2.world.encounters.map((entry) => entry.id) };
  for (const early of [false, true]) {
    const next = new World(cleared2).findMoreMonsters({ random: () => 0, early: early });
    expect(next.world.tileset === wave2.world.tileset).toBe(!early);
    expect(hasInteriorThroughTrail(next.world)).toBe(true);
    expect(restartCheckpoint(next).world).toEqual(iteration20World);
  }
});
