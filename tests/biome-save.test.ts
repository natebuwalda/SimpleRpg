import { localRoster } from './local-roster';
import { currentRosterFixture } from './fixtures';
import { adventureSnapshot } from './fixtures';
import { projectAdventure } from '../src/game/roster';
import { legacyIdentity } from './skill-fixtures';
import { expect, test } from 'vitest';
import { parseCheckpoint } from '../src/game/save';
import { getSaveKeys } from '../src/game/save-keys';
import { World, restartCheckpoint } from '../src/game/world';
import type { Checkpoint } from '../src/game/types';
import { makeCheckpoint, worldWithSpecies } from './fixtures';

const id = '00000000-0000-4000-8000-000000000001';
const clear = (checkpoint: Checkpoint): Checkpoint => ({
  ...checkpoint,
  completedEncounterIds: checkpoint.world.encounters.map((entry) => entry.id),
});
const fixed = () => 0;
const keys = getSaveKeys('/SimpleRpg/acceptance/');
const source = keys.previous.find((entry) => entry.version === 16)!.key;

function storageFixture(checkpoint: Checkpoint, version: 16 | 26 = 16, allowEarlyBiome = false) {
  const fixture = {
    version,
    slots: [
      {
        id,
        revision: 1,
        status: 'active',
        checkpoint:
          version === 16
            ? {
                ...checkpoint,
                ...legacyIdentity(checkpoint),
                version: 15,
                biomeRotation: undefined,
                equipment: { unlockedTier: 2, weapon: 't2-weapon-1', armor: null },
              }
            : checkpoint,
      },
      {
        id: '00000000-0000-4000-8000-000000000002',
        revision: 8,
        status: 'defeated',
        checkpoint: {
          ...makeCheckpoint(),
          character: { ...makeCheckpoint().character, classId: 'rogue' },
          currentResources: 2,
          ...(version === 16
            ? {
                ...legacyIdentity({
                  ...makeCheckpoint(),
                  character: { ...makeCheckpoint().character, classId: 'rogue' },
                }),
                version: 15,
                biomeRotation: undefined,
                equipment: { unlockedTier: 1, weapon: null, armor: null },
              }
            : {}),
        },
      },
    ],
  };
  const raw = JSON.stringify(
    version === 16 ? fixture : currentRosterFixture(fixture as Parameters<typeof currentRosterFixture>[0]),
  );
  const data = new Map([[version === 16 ? source : keys.current, raw]]);
  let blocked = false;
  let queue = Promise.resolve();
  const store = localRoster({
    storage: {
      getItem: (key) => data.get(key) ?? null,
      setItem(key, value) {
        if (blocked) throw Error('quota');
        data.set(key, value);
      },
    },
    locks: {
      request<T>(_key: string, run: () => T | Promise<T>) {
        const next = queue.then(run);
        queue = next.then(() => undefined);
        return next;
      },
    },
    key: keys.current,
    newWaveRandom: fixed,
    allowEarlyBiome,
  });
  return {
    data,
    raw,
    store,
    block: (value: boolean) => {
      blocked = value;
    },
  };
}

const find = { type: 'findMoreMonsters', id, expectedRevision: 1 } as const;

test('acceptance reads and retains its Iteration 19 roster until a successful new write', async () => {
  const checkpoint = makeCheckpoint();
  const cleared = clear({
    ...checkpoint,
    wave: 7,
    earlyBlackMarketWave: null,
    equipment: { weapon: 'weapon:melee:prowess-resistance:2', armor: 'armor:prowess-resistance:1' },
    world: worldWithSpecies(checkpoint.world, ['pudding', 'thug', 'warg']),
    progression: { ...checkpoint.progression, level: 2, xp: 3 },
  });
  const { store, data, raw, block } = storageFixture(cleared);
  expect(keys.current).toBe('simple-rpg.acceptance.save.v30');
  expect(source).toBe('simple-rpg.acceptance.save.v16');
  expect(adventureSnapshot(store.read())).toMatchObject({
    status: 'ready',
    source: 16,
    roster: {
      version: 30,
      slots: [
        { checkpoint: { ...cleared, consumables: {} } },
        { status: 'defeated', revision: 8, checkpoint: { currentResources: 2 } },
      ],
    },
  });
  const respec = {
    type: 'respecSkills',
    id,
    expectedRevision: 1,
    skills: checkpoint.character.skills,
  } as const;
  block(true);
  expect((await store.transact(respec)).kind).toBe('write-failed');
  expect(projectAdventure(store.read().roster!.slots[0])!).toEqual({
    ...cleared,
    consumables: { 'health-potion:common:1': 2 },
  });
  expect(data.get(source)).toBe(raw);
  expect(data.has(keys.current)).toBe(false);
  block(false);
  const raced = await Promise.all([store.transact(respec), store.transact(respec)]);
  expect(raced.map((entry) => entry.kind)).toEqual(['saved', 'stale']);
  expect(data.get(source)).toBe(raw);
  expect((await store.transact({ ...find, expectedRevision: 2 })).kind).toBe('saved');
  const converted = store.read().roster;
  expect(projectAdventure(converted!.slots[0])!).toMatchObject({
    wave: 8,
    position: projectAdventure(converted!.slots[0])!.world.spawn,
    progression: cleared.progression,
    equipment: cleared.equipment,
    initialWorld: checkpoint.initialWorld,
    biomeRotation: { index: 0, blockStartWave: 8 },
  });
  data.set(source, 'late old-tab write');
  expect(store.read().roster).toEqual(converted);
  data.set(keys.current, 'bad current');
  expect(store.read()).toMatchObject({ status: 'invalid', raw: 'bad current', roster: null });
});

test('a reset confirmation cannot transfer from an invalid v16 roster to v18', async () => {
  const { store, data } = storageFixture(makeCheckpoint());
  data.set(source, 'broken');
  expect(store.read()).toMatchObject({ status: 'invalid', source: 16 });
  data.set(keys.current, 'broken');
  expect((await store.transact({ type: 'reset', expectedRaw: 'broken', source: 16 })).kind).toBe('stale');
  expect(data.get(keys.current)).toBe('broken');
});

test('only acceptance may advance early and an ordinary save cannot change the rotation', async () => {
  const wave2 = clear(new World(clear(makeCheckpoint())).findMoreMonsters({ random: fixed }));
  const prod = storageFixture(wave2, 26);
  expect((await prod.store.transact({ ...find, early: true })).kind).toBe('invalid');
  expect(prod.data.get(keys.current)).toBe(prod.raw);
  const acceptance = storageFixture(wave2, 26, true);
  expect((await acceptance.store.transact({ ...find, early: true })).kind).toBe('saved');
  const wave3 = projectAdventure(acceptance.store.read().roster!.slots[0])!;
  expect(wave3.world.tileset).not.toBe(wave2.world.tileset);
  expect(wave3.biomeRotation).toMatchObject({ index: 1, blockStartWave: 3 });
  const rotation = wave3.biomeRotation!;
  const changed = { ...wave3, biomeRotation: { ...rotation, blockStartWave: 2 } };
  expect(parseCheckpoint(JSON.stringify(changed))).toBeNull();
  expect(wave3.shops.some((shop) => shop.kind === 'general')).toBe(true);
  expect(
    (
      await acceptance.store.transact({
        type: 'update',
        awards: [],
        id,
        expectedRevision: 2,
        status: 'active',
        checkpoint: changed,
      })
    ).kind,
  ).toBe('invalid');
  const restarted = restartCheckpoint(wave3);
  expect(restarted.world).toEqual(wave3.initialWorld);
  expect(new World(clear(restarted)).findMoreMonsters({ random: () => 0.9 }).world.tileset).toBe(
    rotation.order[0],
  );
});

test('current checkpoints reject malformed schedules and mismatched world tilesets', () => {
  const checkpoint = new World(clear(makeCheckpoint())).findMoreMonsters({ random: fixed });
  const rotation = checkpoint.biomeRotation!;
  for (const invalid of [
    {
      ...checkpoint,
      biomeRotation: { ...rotation, order: [...rotation.order.slice(0, 7), rotation.order[0]] },
    },
    { ...checkpoint, biomeRotation: { ...rotation, order: rotation.order.slice(1) } },
    { ...checkpoint, biomeRotation: { ...rotation, index: 7 } },
    { ...checkpoint, world: { ...checkpoint.world, tileset: 'unknown' } },
    { ...checkpoint, world: { ...checkpoint.world, tileset: 'forest' } },
    { ...checkpoint, initialWorld: { ...checkpoint.initialWorld, tileset: 'desert' } },
  ])
    expect(parseCheckpoint(JSON.stringify(invalid))).toBeNull();
});
