import { parseShops } from '../src/game/shop-save';
import { currentRosterFixture } from './fixtures';
import { adventureSnapshot } from './fixtures';
import { projectAdventure } from '../src/game/roster';
import { legacyIdentity } from './skill-fixtures';
import { expect, test } from 'vitest';
import { nextBiome } from '../src/game/biome-rotation';
import { localRoster } from './local-roster';
import type { RosterCommand } from '../src/application/roster-service';
import type { SaveLocks } from '../src/infrastructure/save-coordinator';
import { parseCheckpoint } from '../src/game/save';
import { stockShop } from '../src/game/shops';
import { World, restartCheckpoint } from '../src/game/world';
import type { Checkpoint } from '../src/game/types';
import { makeCheckpoint, worldWithSpecies } from './fixtures';

const key = 'game.save.v29';
const id = '00000000-0000-4000-8000-000000000001';
const item = 'weapon:melee:prowess:1';
const shop = stockShop('general', { x: 4, y: 3 }, 2, () => 0);
const zero = () => 0;

function atStore(): Checkpoint {
  const cp = makeCheckpoint();
  const next = nextBiome(1, null, zero);
  const world = { ...worldWithSpecies(cp.world, ['slime', 'thug', 'warg']), tileset: next.tileset };
  return {
    ...cp,
    world,
    wave: 2,
    biomeRotation: next.rotation,
    shops: [shop],
    earlyBlackMarketWave: 4,
    inventory: { [item]: 1 },
    gold: '9007199254740997',
  };
}

function storageFixture(values: Map<string, string>) {
  let blocked = false;
  let queue = Promise.resolve();
  const locks: SaveLocks = {
    request<T>(_name: string, run: () => T | PromiseLike<T>) {
      const result = queue.then(run);
      queue = result.then(
        () => undefined,
        () => undefined,
      );
      return result;
    },
  };
  const storage = {
    getItem: (name: string) => values.get(name) ?? null,
    setItem(name: string, value: string) {
      if (blocked) throw Error('Quota');
      values.set(name, value);
    },
  };
  return {
    store: localRoster({ storage, locks, key, newWaveRandom: zero, newAdventureRandom: zero }),
    block: (value: boolean) => {
      blocked = value;
    },
  };
}

function envelope(checkpoint: unknown, version = 26) {
  return JSON.stringify(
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
}

const buy = { type: 'buyGear', id, expectedRevision: 1, shop: 'general', offerIndex: 0 } as const;
const sell = { type: 'sellGear', id, expectedRevision: 1, shop: 'general', item } as const;

test('a failed buy retains exact gold and stock, and a second tab cannot buy the same offer', async () => {
  const checkpoint = atStore();
  const raw = envelope(checkpoint);
  const data = new Map([[key, raw]]);
  const { store, block } = storageFixture(data);
  block(true);
  expect((await store.transact(buy)).kind).toBe('write-failed');
  expect(data.get(key)).toBe(raw);
  block(false);
  expect(
    (await Promise.all([store.transact(buy), store.transact(buy)])).map((result) => result.kind),
  ).toEqual(['saved', 'stale']);
  expect((await store.transact({ ...buy, expectedRevision: 2 })).kind).toBe('invalid');
  const bought = projectAdventure(store.read().roster!.slots[0])!;
  expect(bought).toMatchObject({ gold: '9007199254740991', inventory: { [item]: 2 } });
  expect(bought.shops[0].offers[0]).toEqual({ item, sold: true });
  expect((await store.transact({ ...sell, expectedRevision: 2 })).kind).toBe('saved');
  const saved = projectAdventure(store.read().roster!.slots[0])!;
  expect(saved.gold).toBe('9007199254740993');
  expect(saved.inventory[item]).toBe(1);
  expect(saved.shops[0].offers[0]).toEqual({ item, sold: true });
});

test('the transaction checks shop, distance, exact offer, balance and bag ownership', async () => {
  for (const [checkpoint, command] of [
    [{ ...atStore(), gold: '5' }, buy],
    [{ ...atStore(), position: { x: 8, y: 7 } }, buy],
    [atStore(), { ...buy, shop: 'traveling' }],
    [atStore(), { ...buy, offerIndex: 10 }],
    [atStore(), { ...buy, offerIndex: 1.5 }],
    [{ ...atStore(), inventory: {}, equipment: { weapon: item, armor: null } }, sell],
  ] satisfies [Checkpoint, RosterCommand][]) {
    const raw = envelope(checkpoint);
    const data = new Map([[key, raw]]);
    const { store } = storageFixture(data);
    expect((await store.transact(command)).kind).toBe('invalid');
    expect(data.get(key)).toBe(raw);
  }
});

test('autosave cannot replace shop state and the parser rejects malformed placements or stock', async () => {
  const checkpoint = atStore();
  const { store } = storageFixture(new Map([[key, envelope(checkpoint)]]));
  for (const changes of [
    { shops: [] },
    { earlyBlackMarketWave: 5 },
    { shops: [{ ...shop, offers: shop.offers.map((offer) => ({ ...offer, sold: true })) }] },
  ]) {
    expect(
      (
        await store.transact({
          type: 'update',
          id,
          expectedRevision: 1,
          checkpoint: { ...checkpoint, ...changes },
          status: 'active',
          awards: [],
        })
      ).kind,
    ).toBe('invalid');
  }
  for (const shops of [
    [{ ...shop, position: checkpoint.world.spawn }],
    [shop, shop],
    [{ ...shop, kind: ['traveling'], discountIndex: null, offers: shop.offers.slice(1) }],
    [{ ...shop, discountIndex: 0 }],
    [{ ...shop, offers: shop.offers.slice(1) }],
    [{ ...shop, offers: [{ item: 'weapon:melee:prowess:2', sold: false }, ...shop.offers.slice(1)] }],
  ]) {
    expect(parseCheckpoint(JSON.stringify({ ...checkpoint, shops }))).toBeNull();
  }
  expect(parseCheckpoint(JSON.stringify({ ...checkpoint, earlyBlackMarketWave: 2 }))).toBeNull();
});

test('older maps remain exact, with the first successful Find scheduling the remaining early market', async () => {
  const current = atStore();
  current.wave = 4;
  current.world = worldWithSpecies(current.world, ['slime', 'thug', 'ooze']);
  current.completedEncounterIds = current.world.encounters.map((encounter) => encounter.id);
  const { shops, earlyBlackMarketWave, ...prior } = current;
  const raw = envelope(
    {
      ...prior,
      ...legacyIdentity(current),
      version: 18,
      equipment: { ...prior.equipment, weapon: null },
      inventory: { 'weapon:prowess:1': 1 },
    },
    20,
  );
  const oldKey = 'game.save.v20';
  const data = new Map([[oldKey, raw]]);
  const { store, block } = storageFixture(data);
  expect(adventureSnapshot(store.read())).toMatchObject({
    source: 20,
    roster: {
      slots: [
        {
          checkpoint: {
            world: prior.world,
            version: 24,
            consumables: {},
            shops: [],
            earlyBlackMarketWave: null,
          },
        },
      ],
    },
  });
  const respec = { type: 'respecSkills', id, expectedRevision: 1, skills: current.character.skills } as const;
  block(true);
  expect((await store.transact(respec)).kind).toBe('write-failed');
  expect(data.has(key)).toBe(false);
  expect(data.get(oldKey)).toBe(raw);
  block(false);
  expect((await store.transact(respec)).kind).toBe('saved');
  expect((await store.transact({ type: 'findMoreMonsters', id, expectedRevision: 2 })).kind).toBe('saved');
  const found = projectAdventure(store.read().roster!.slots[0])!;
  expect(found).toMatchObject({
    wave: 5,
    earlyBlackMarketWave: 5,
    gold: prior.gold,
    inventory: prior.inventory,
    initialWorld: prior.initialWorld,
  });
  expect(found.shops.map((entry) => entry.kind)).toEqual(['general', 'traveling', 'black-market']);
  expect(data.get(oldKey)).toBe(raw);
});

test('new runs keep the chosen early Black Market wave across Find and reroll it on Restart', () => {
  const cp = atStore();
  const cleared: Checkpoint = { ...cp, completedEncounterIds: cp.world.encounters.map((entry) => entry.id) };
  expect(new World(cleared).findMoreMonsters({ random: () => 0.9 })).toMatchObject({
    wave: 3,
    earlyBlackMarketWave: 4,
    shops: [],
  });
  const restarted = restartCheckpoint(cp, () => 0.99);
  expect(restarted).toMatchObject({
    wave: 1,
    earlyBlackMarketWave: 5,
    shops: [],
    gold: cp.gold,
    inventory: cp.inventory,
    world: cp.initialWorld,
  });
});

test.each(['general', 'traveling', 'black-market'] as const)(
  '%s stock preserves its slots and accepts gear-only saves',
  (kind) => {
    const { world } = atStore();
    const stock = stockShop(kind, shop.position, 2, zero);
    const parse = (consumableOffers: unknown) =>
      parseShops([{ ...stock, consumableOffers }], world, 2, true, kind === 'black-market' ? 2 : 4, true);
    expect(parse(stock.consumableOffers)).toEqual([stock]);
    expect(parse([])).toEqual([{ ...stock, consumableOffers: [] }]);
    expect(parse([...stock.consumableOffers].reverse())).toBeNull();
    expect(parse(stock.consumableOffers.map((offer) => ({ ...offer, sold: 0 })))).toBeNull();
  },
);
test('only the black market elixir slot may contain an epic consumable', () => {
  const stock = stockShop('black-market', shop.position, 2, zero);
  const parse = (potion: string, elixir: string) =>
    parseShops(
      [{ ...stock, consumableOffers: [potion, elixir].map((item) => ({ item, sold: false })) }],
      atStore().world,
      2,
      true,
      2,
      true,
    );
  expect(parse('health-potion:rare:1', 'cunning-elixir:epic:1')).not.toBeNull();
  expect(parse('health-potion:epic:1', 'cunning-elixir:rare:1')).toBeNull();
  expect(parse('health-potion:rare:1', 'cunning-elixir:common:1')).toBeNull();
});
