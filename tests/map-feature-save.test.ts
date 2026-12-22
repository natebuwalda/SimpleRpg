import { Progression } from '../src/game/progression';
import { currentRosterFixture } from './fixtures';
import { adventureSnapshot } from './fixtures';
import { projectAdventure } from '../src/game/roster';
import { legacyIdentity } from './skill-fixtures';
import { expect, test } from 'vitest';
import {
  checkTrapDetection,
  initializeMapFeatures,
  resolveMapFeature,
  type DetectionPair,
  type MapFeatureLayout,
} from '../src/game/map-features';
import { localRoster } from './local-roster';
import type { RosterCommand } from '../src/application/roster-service';
import { World, createCheckpoint, generateWorld } from '../src/game/world';
import { makeCheckpoint } from './fixtures';
import type { Checkpoint } from '../src/game/types';

const id = '00000000-0000-4000-8000-000000000001';
const key = 'game.save.v29';
const open = { type: 'openChest', id, expectedRevision: 1 } as const;
const locks = { request: async <T>(_key: string, run: () => T | Promise<T>) => run() };

function fixture(checkpoint: unknown, source = key, version = 26) {
  const raw = JSON.stringify(
    version === 26
      ? currentRosterFixture({
          slots: [
            {
              id,
              revision: 1,
              status: 'active',
              checkpoint: checkpoint as import('../src/game/types').Checkpoint,
            },
          ],
        })
      : { version, slots: [{ id, revision: 1, status: 'active', checkpoint }] },
  );
  const data = new Map([[source, raw]]);
  let fail = false;
  const store = localRoster({
    storage: {
      getItem: (name) => data.get(name) ?? null,
      setItem(name, value) {
        if (fail) throw Error('quota');
        data.set(name, value);
      },
    },
    locks,
    key,
    newAdventureRandom: () => 0,
  });
  return {
    store,
    data,
    raw,
    block: (value: boolean) => {
      fail = value;
    },
  };
}

test('one tutorial claim survives a failed write and Restart', async () => {
  const base = createCheckpoint(
    generateWorld(() => 0),
    undefined,
    () => 0,
  );
  const cp = { ...base, position: base.world.features!.chest.position };
  const { store, data, raw, block } = fixture(cp);
  block(true);
  expect((await store.transact(open)).kind).toBe('write-failed');
  expect(data.get(key)).toBe(raw);
  block(false);
  const expected = resolveMapFeature(cp, open);
  expect(await store.transact(open)).toMatchObject({ kind: 'saved', featureOutcome: expected });
  expect((await store.transact(open)).kind).toBe('stale');
  const completed = projectAdventure(store.read().roster!.slots[0])!;
  expect(completed).toMatchObject({
    initialChestOpened: true,
    mapFeatures: { chestOpened: true },
    progression: cp.progression,
    gold: cp.gold,
  });
  expect(adventureSnapshot(await store.transact({ type: 'restart', id, expectedRevision: 2 }))).toMatchObject(
    {
      kind: 'saved',
      slot: {
        checkpoint: {
          world: cp.initialWorld,
          mapFeatures: { chestOpened: true },
          consumables: completed.consumables,
          inventory: completed.inventory,
        },
      },
    },
  );
});

test('a lethal trapped chest spends the trap without awarding loot', async () => {
  const one = makeCheckpoint();
  const two = new World({
    ...one,
    completedEncounterIds: one.world.encounters.map((enemy) => enemy.id),
  }).findMoreMonsters({ random: () => 0 });
  const layout = two.world.features!;
  let cp = { ...two, hp: 1, overextended: 2, position: layout.chest.position };
  for (let seed = 0; seed < 512; seed++) {
    cp = initializeMapFeatures({
      ...cp,
      world: { ...two.world, features: { ...layout, trap: { ...layout.trap!, seed } } },
    });
    if (resolveMapFeature(cp, open)?.status === 'defeated') break;
  }
  const { store, data, raw, block } = fixture(cp);
  block(true);
  expect((await store.transact(open)).kind).toBe('write-failed');
  expect(data.get(key)).toBe(raw);
  block(false);
  expect(adventureSnapshot(await store.transact(open))).toMatchObject({
    kind: 'saved',
    featureOutcome: { reward: null, trapRoll: { damage: expect.any(Number) } },
    slot: {
      status: 'defeated',
      checkpoint: {
        mapFeatures: { chestOpened: false, trapSpent: true },
        consumables: cp.consumables,
        hp: 1,
        overextended: 0,
        progression: cp.progression,
        gold: cp.gold,
      },
    },
  });
});

test('Iteration 25 progress migrates without adding features to its saved map', async () => {
  const base = makeCheckpoint();
  const cp = {
    ...base,
    ...legacyIdentity(base),
    version: 20,
    hp: 3,
    consumables: { 'health-potion:common:1': 1 },
  };
  const { store } = fixture(cp, 'game.save.v22', 22);
  expect(adventureSnapshot(store.read())).toMatchObject({
    source: 22,
    roster: { version: 29, slots: [{ checkpoint: { ...base, hp: cp.hp, consumables: cp.consumables } }] },
  });
});

function trapMap() {
  const base = makeCheckpoint();
  return new World({
    ...base,
    completedEncounterIds: base.world.encounters.map((enemy) => enemy.id),
  }).findMoreMonsters({ random: () => 0.4 });
}

function withDetectionSeed(checkpoint: Checkpoint, misses: DetectionPair[], hit?: DetectionPair): Checkpoint {
  const layout = checkpoint.world.features!;
  const progress = { chestOpened: false, trapSpent: false, trapDetected: false, checkedPairs: [] };
  for (let seed = 0; seed < 2048; seed++) {
    const features: MapFeatureLayout = { ...layout, trap: { ...layout.trap!, seed } };
    if (misses.some((pair) => checkTrapDetection(features, progress, pair).trapDetected)) continue;
    if (hit && !checkTrapDetection(features, progress, hit).trapDetected) continue;
    return initializeMapFeatures({ ...checkpoint, world: { ...checkpoint.world, features } });
  }
  throw Error('No seed satisfies fixture checks');
}

test('ordinary movement preserves discovery while gear, Skills, and map elixirs check new pairs once', async () => {
  const base = trapMap();
  const armor = 'armor:cunning:1';
  const elixir = 'cunning-elixir:common:1';
  const cp = withDetectionSeed(
    {
      ...base,
      inventory: { [armor]: 1 },
      consumables: { [elixir]: 1 },
      progression: new Progression(base.progression).awardXp(5),
    },
    [
      { cunning: 3, detection: 2 },
      { cunning: 5, detection: 2 },
      { cunning: 3, detection: 3 },
    ],
    { cunning: 4, detection: 3 },
  );
  const { store } = fixture(cp);
  const update = {
    type: 'update',
    id,
    expectedRevision: 1,
    status: 'active',
    checkpoint: cp,
    awards: [],
  } as const;
  expect(adventureSnapshot(await store.transact(update))).toMatchObject({
    kind: 'saved',
    slot: { checkpoint: { mapFeatures: cp.mapFeatures } },
  });
  expect(
    (await store.transact({ type: 'equip', id, expectedRevision: 2, loadout: { weapon: null, armor } })).kind,
  ).toBe('saved');
  expect(
    (await store.transact({ type: 'equip', id, expectedRevision: 3, loadout: { weapon: null, armor: null } }))
      .kind,
  ).toBe('saved');
  expect(
    (
      await store.transact({
        type: 'spendPoint',
        id,
        expectedRevision: 4,
        rating: { group: 'skills', key: 'detection' },
      })
    ).kind,
  ).toBe('saved');
  expect((await store.transact({ type: 'useItem', id, expectedRevision: 5, item: elixir })).kind).toBe(
    'saved',
  );
  expect(projectAdventure(store.read().roster!.slots[0])!.mapFeatures).toMatchObject({
    trapDetected: true,
    checkedPairs: [
      { cunning: 3, detection: 2 },
      { cunning: 5, detection: 2 },
      { cunning: 3, detection: 3 },
      { cunning: 4, detection: 3 },
    ],
  });
});

test('combat settlement checks an elixir replacement and its expiry before publishing discovery', async () => {
  const base = trapMap();
  const boost = 'cunning-elixir:common:1';
  const cp = withDetectionSeed(
    {
      ...base,
      consumables: { [boost]: 1 },
      activeElixir: { item: 'cunning-elixir:rare:1', remaining: 1 },
    },
    [
      { cunning: 5, detection: 2 },
      { cunning: 4, detection: 2 },
    ],
    { cunning: 3, detection: 2 },
  );
  const ids = cp.world.encounters.slice(0, 2).map((enemy) => enemy.id);
  const { store, block } = fixture(cp);
  const update: RosterCommand = {
    type: 'update',
    id,
    expectedRevision: 1,
    status: 'active',
    checkpoint: {
      ...cp,
      consumables: {},
      activeElixir: null,
      completedEncounterIds: ids,
      progression: new Progression(cp.progression).awardXp(2),
      gold: '2',
    },
    awards: ids.map((encounterId) => ({ encounterId, loot: { gold: 1, gear: null } })),
    settlements: ids.map((encounterId, index) => ({
      encounterId,
      result: 'victory' as const,
      used: index === 0 ? [boost] : [],
    })),
  } as const;
  block(true);
  expect((await store.transact(update)).kind).toBe('write-failed');
  expect(projectAdventure(store.read().roster!.slots[0])!.mapFeatures).toEqual(cp.mapFeatures);
  block(false);
  expect(adventureSnapshot(await store.transact(update))).toMatchObject({
    kind: 'saved',
    slot: {
      checkpoint: {
        mapFeatures: {
          trapDetected: true,
          checkedPairs: [
            { cunning: 5, detection: 2 },
            { cunning: 4, detection: 2 },
            { cunning: 3, detection: 2 },
          ],
        },
      },
    },
  });
});
