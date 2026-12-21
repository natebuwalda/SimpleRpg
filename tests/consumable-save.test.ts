import { RosterStore } from '../src/game/roster-store';
import { currentRosterFixture } from './fixtures';
import { adventureSnapshot } from './fixtures';
import { projectAdventure } from '../src/game/roster';
import { legacyIdentity } from './skill-fixtures';
import { expect, test } from 'vitest';
import { nextBiome } from '../src/game/biome-rotation';
import { stockShop } from '../src/game/shops';
import { Progression, createProgression } from '../src/game/progression';
import { makeCheckpoint, worldWithSpecies } from './fixtures';
import type { Checkpoint } from '../src/game/types';

const key = 'game.save.v29',
  prior = 'game.save.v21';
const id = '00000000-0000-4000-8000-000000000001';
const potion = 'health-potion:common:1';
const resource = 'resource-potion:epic:3';
const elixir = 'resistance-elixir:rare:1';
const locks = { request: async <T>(_key: string, run: () => T | Promise<T>) => run() };
const rosterRaw = (checkpoint: unknown, version = 26) =>
  JSON.stringify(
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

function setup(checkpoint: unknown, source = key, version = 26) {
  const raw = rosterRaw(checkpoint, version);
  const data = new Map([[source, raw]]);
  let fail = false;
  const store = new RosterStore({
    storage: {
      getItem: (name) => data.get(name) ?? null,
      setItem: (name, value) => {
        if (fail) throw Error('Quota');
        data.set(name, value);
      },
    },
    locks,
    key,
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

test('a migrated Wave 1 receives the starter allocation once and retries locked map use', async () => {
  const base = makeCheckpoint();
  const { consumables, activeElixir, overextended, warriorCharge, ...priorCheckpoint } = base;
  const { store, data, raw, block } = setup(
    { ...priorCheckpoint, ...legacyIdentity(base), version: 19, hp: 3 },
    prior,
    21,
  );
  expect(adventureSnapshot(store.read())).toMatchObject({
    source: 21,
    roster: { slots: [{ checkpoint: { consumables: { [potion]: 2 }, hp: 3 } }] },
  });
  expect(
    (await store.transact({ type: 'respecSkills', id, expectedRevision: 1, skills: base.character.skills }))
      .kind,
  ).toBe('saved');
  const use = { type: 'useItem', item: potion, id, expectedRevision: 2 } as const;
  block(true);
  expect((await store.transact(use)).kind).toBe('write-failed');
  expect(store.read().roster?.slots[0].revision).toBe(2);
  block(false);
  expect((await store.transact(use)).kind).toBe('saved');
  expect(data.get(prior)).toBe(raw);
  expect((await store.transact(use)).kind).toBe('stale');
  expect((await store.transact({ ...use, expectedRevision: 3 })).kind).toBe('invalid');
  expect(projectAdventure(store.read().roster!.slots[0])!).toMatchObject({
    hp: 5,
    consumables: { [potion]: 1 },
  });
});

test('locked trades buy and sell a copy and preserve the exact gold balance and stocked gear', async () => {
  const cp = makeCheckpoint();
  const { tileset, rotation } = nextBiome(1, null, () => 0);
  const shop = stockShop('general', { x: 4, y: 3 }, 2, () => 0);
  const checkpoint: Checkpoint = {
    ...cp,
    wave: 2,
    earlyBlackMarketWave: 4,
    biomeRotation: rotation,
    shops: [shop],
    world: { ...worldWithSpecies(cp.world, ['slime', 'warg', 'thug']), tileset },
    gold: '9007199254740997',
    consumables: {},
  };
  const { store, block, data, raw } = setup(checkpoint);
  const buy = { type: 'buyConsumable', shop: 'general', offerIndex: 0, id, expectedRevision: 1 } as const;
  block(true);
  expect((await store.transact(buy)).kind).toBe('write-failed');
  expect(data.get(key)).toBe(raw);
  block(false);
  expect((await store.transact(buy)).kind).toBe('saved');
  expect((await store.transact(buy)).kind).toBe('stale');
  expect((await store.transact({ ...buy, expectedRevision: 2 })).kind).toBe('invalid');
  expect(
    (await store.transact({ type: 'sellConsumable', shop: 'general', item: potion, id, expectedRevision: 2 }))
      .kind,
  ).toBe('saved');
  const after = projectAdventure(store.read().roster!.slots[0])!;
  expect(after.gold).toBe('9007199254740995');
  expect(after.shops[0].offers).toEqual(shop.offers);
  expect(after.shops[0].consumableOffers[0]).toEqual({ item: potion, sold: true });
  expect(after.consumables).toEqual({});
});

test('an ordered retry applies each outcome and item only once across escape, victory and defeat', async () => {
  const cp = { ...makeCheckpoint(), consumables: { [resource]: 1, [elixir]: 1, [potion]: 1 } };
  const { store, block, data, raw } = setup(cp);
  const settlements = [
    { encounterId: 'slime-1', result: 'escaped', used: [resource] },
    { encounterId: 'slime-1', result: 'victory', used: [elixir] },
    { encounterId: 'slime-2', result: 'defeat', used: [potion] },
  ] as const;
  const next: Checkpoint = {
    ...cp,
    consumables: {},
    overextended: 0,
    activeElixir: { item: elixir, remaining: 1 },
    gold: '1',
    progression: new Progression(createProgression()).awardXp(1),
    completedEncounterIds: ['slime-1'],
  };
  const update = {
    type: 'update',
    id,
    expectedRevision: 1,
    status: 'defeated',
    checkpoint: next,
    awards: [{ encounterId: 'slime-1', loot: { gold: 1, gear: null } }],
    settlements,
  } as const;
  expect((await store.transact({ ...update, settlements: [...settlements].reverse() })).kind).toBe('invalid');
  expect((await store.transact({ ...update, settlements: [] })).kind).toBe('invalid');
  expect(
    (await store.transact({ ...update, checkpoint: { ...update.checkpoint, overextended: 1 } })).kind,
  ).toBe('invalid');
  block(true);
  expect((await store.transact(update)).kind).toBe('write-failed');
  expect(data.get(key)).toBe(raw);
  block(false);
  expect((await store.transact(update)).kind).toBe('saved');
  expect((await store.transact(update)).kind).toBe('stale');
  expect(adventureSnapshot(store.read().roster?.slots[0])).toMatchObject({
    status: 'defeated',
    checkpoint: next,
  });
});
