import { localRoster } from './local-roster';
import { Character } from '../src/game/character';
import { adventureSnapshot } from './fixtures';
import { projectAdventure } from '../src/game/roster';
import { legacyIdentity } from './skill-fixtures';
import { expect, test } from 'vitest';
import { iteration20World } from '../e2e/iteration20-world';
import { sidePathWorld } from '../e2e/side-path-world';
import type { SaveLocks } from '../src/infrastructure/save-coordinator';
import { parseCheckpoint } from '../src/game/save';
import { loadRoster } from '../src/infrastructure/roster-storage';
import { getSaveKeys } from '../src/game/save-keys';
import { transition } from '../src/game/session';
import { isReachableLayout, isValidLayout } from '../src/game/terrain';
import { createCheckpoint, restartCheckpoint } from '../src/game/world';

const id = '00000000-0000-4000-8000-000000000001';
const checkpoint = createCheckpoint(iteration20World, undefined, () => 0);
const migrated = {
  ...checkpoint,
  waveRules: 'bestiary' as const,
  earlyBlackMarketWave: null,
  hp: new Character(checkpoint.character).stats.maxHp,
};
const raw = (version: 16 | 17 | 18) =>
  JSON.stringify({
    version,
    slots: [
      {
        id,
        revision: 1,
        status: 'active',
        checkpoint: {
          ...migrated,
          ...legacyIdentity(migrated),
          version: version === 16 ? 15 : 16,
          biomeRotation: version === 16 ? undefined : null,
          equipment: { unlockedTier: 1, weapon: null, armor: null },
          inventory: undefined,
          gold: undefined,
        },
      },
    ],
  });
const key = 'simple-rpg.save.v30',
  recent = 'simple-rpg.save.v17',
  old = 'simple-rpg.save.v16';

test.each([false, true])(
  'a saved side path with room=%s resumes and restores its original map',
  (withRoom) => {
    const world = sidePathWorld(withRoom);
    const original = createCheckpoint(world);
    const saved = {
      ...original,
      position: { x: 10, y: withRoom ? 15 : 13 },
      completedEncounterIds: withRoom ? ['slime-3'] : [],
    };
    const encounters = world.encounters.map((entry) => entry.position);
    expect(isReachableLayout(world, encounters)).toBe(true);
    if (!withRoom) expect(isValidLayout(world, encounters)).toBe(false);
    const parsed = parseCheckpoint(JSON.stringify(saved));
    expect(parsed).toEqual(saved);
    expect(transition({ kind: 'title' }, { type: 'continue', checkpoint: parsed! })).toMatchObject({
      checkpoint: saved,
    });
    expect(restartCheckpoint(parsed!)).toMatchObject({
      world,
      position: original.position,
      completedEncounterIds: [],
    });
    const disconnected = world.tiles.map((row, y) => (y === 9 ? '4'.repeat(world.width) : row));
    expect(
      parseCheckpoint(JSON.stringify({ ...original, world: { ...world, tiles: disconnected } })),
    ).toBeNull();
    expect(
      parseCheckpoint(JSON.stringify({ ...original, world: { ...world, spawn: { x: 0, y: 0 } } })),
    ).toBeNull();
    expect(
      parseCheckpoint(
        JSON.stringify({
          ...original,
          world: {
            ...world,
            encounters: [{ ...world.encounters[0], position: { x: 2, y: 2 } }, ...world.encounters.slice(1)],
          },
        }),
      ),
    ).toBeNull();
  },
);

test('first present version is authoritative, including corrupt newer data', () => {
  const data = new Map([[old, raw(16)]]);
  const storage = { getItem: (key: string) => data.get(key) ?? null };
  expect(adventureSnapshot(loadRoster(storage, key))).toMatchObject({
    status: 'ready',
    source: 16,
    roster: { version: 30, slots: [{ checkpoint: migrated }] },
  });
  data.set(recent, raw(17));
  expect(adventureSnapshot(loadRoster(storage, key))).toMatchObject({
    status: 'ready',
    source: 17,
    roster: { version: 30, slots: [{ checkpoint: migrated }] },
  });
  data.set(recent, 'bad');
  expect(adventureSnapshot(loadRoster(storage, key))).toMatchObject({
    status: 'invalid',
    source: 17,
    raw: 'bad',
  });
  data.set(key, 'bad current');
  expect(loadRoster(storage, key)).toEqual({ status: 'invalid', raw: 'bad current', roster: null });
  expect(loadRoster(storage, getSaveKeys('/SimpleRpg/acceptance/').current)).toMatchObject({
    status: 'empty',
  });
});

test('two first writes produce one current record and preserve both older sources', async () => {
  const data = new Map([
    [recent, raw(17)],
    [old, raw(16)],
  ]);
  let quota = true;
  let queue = Promise.resolve();
  const lockNames: string[] = [];
  const storage = {
    getItem: (name: string) => data.get(name) ?? null,
    setItem(name: string, value: string) {
      if (quota) throw Error('quota');
      data.set(name, value);
    },
  };
  const locks: SaveLocks = {
    request<T>(name: string, run: () => T | Promise<T>) {
      lockNames.push(name);
      const next = queue.then(run);
      queue = next.then(() => undefined);
      return next;
    },
  };
  const store = localRoster({ storage, locks, key, newAdventureRandom: () => 0 });
  const otherTab = localRoster({ storage, locks, key, newAdventureRandom: () => 0 });
  const respec = {
    type: 'respecSkills',
    id,
    expectedRevision: 1,
    skills: migrated.character.skills,
  } as const;
  expect((await store.transact(respec)).kind).toBe('write-failed');
  expect(projectAdventure(store.read().roster!.slots[0])!).toEqual(migrated);
  expect(data.has(key)).toBe(false);
  quota = false;
  expect(
    (await Promise.all([store.transact(respec), otherTab.transact(respec)])).map((result) => result.kind),
  ).toEqual(['saved', 'stale']);
  expect(lockNames).toEqual(['simple-rpg.save', 'simple-rpg.save', 'simple-rpg.save']);
  expect(data.get(recent)).toBe(raw(17));
  expect(data.get(old)).toBe(raw(16));
  data.set(recent, 'late v17');
  data.set(old, 'late v16');
  expect(adventureSnapshot(store.read().roster)).toMatchObject({
    version: 30,
    slots: [{ revision: 2, checkpoint: migrated }],
  });
});

test('identical unreadable bytes from a different key require fresh confirmation', async () => {
  const data = new Map([[old, 'broken']]);
  const store = localRoster({
    storage: {
      getItem: (name) => data.get(name) ?? null,
      setItem(name, value) {
        data.set(name, value);
      },
    },
    locks: { request: async (_name, run) => run() },
    key,
  });
  expect(store.read()).toMatchObject({ status: 'invalid', source: 16 });
  data.set(recent, 'broken');
  expect((await store.transact({ type: 'reset', expectedRaw: 'broken', source: 16 })).kind).toBe('stale');
  expect(data.has(key)).toBe(false);
  expect((await store.transact({ type: 'reset', expectedRaw: 'broken', source: 17 })).kind).toBe('saved');
  expect(store.read().roster).toMatchObject({ version: 30, slots: [], vault: { gold: '0', inventory: {} } });
  expect(data.get(recent)).toBe('broken');
  expect(data.get(old)).toBe('broken');
});
