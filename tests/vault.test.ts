import { expect, test } from 'vitest';
import { characterId, currentRosterFixture, makeCheckpoint, makeWorld } from './fixtures';
import { localRoster } from './local-roster';
import { getSaveKeys } from '../src/game/save-keys';
import { parseRoster } from '../src/game/save';
import { emptyRoster } from '../src/game/vault';

const key = getSaveKeys('/SimpleRpg/').current;
const old = 'simple-rpg.save.v29';
const sword = 'weapon:melee:prowess:3';
const potion = 'health-potion:common:1';
function legacy() {
  const { slots } = currentRosterFixture({
    slots: [1, 2, 3].map((index) => ({
      id: characterId(index),
      revision: 1,
      status: 'active',
      checkpoint: makeCheckpoint(),
    })),
  });
  const [first, second, copy] = slots;
  first!.shared.gold = '9007199254740993';
  second!.shared.gold = '7';
  first!.shared.inventory = { [sword]: 1 };
  second!.shared.equipment.weapon = sword;
  first!.shared.materials = { 'weapon:1': 2 };
  second!.shared.materials = { 'weapon:1': 3 };
  second!.shared.ownedKitTiers = [1, 2];
  second!.shared.equippedKitTier = 2;
  copy!.shared.character = { ...copy!.shared.character, name: 'Test Adventurer' };
  copy!.shared.gold = '999999';
  return { version: 29, slots };
}

function fixture() {
  const bytes = JSON.stringify(legacy());
  const data = new Map([[old, bytes]]);
  let fail = false;
  let id = 4;
  const store = localRoster({
    key,
    locks: { request: async (_name, run) => run() },
    storage: {
      getItem: (name) => data.get(name) ?? null,
      setItem(name, value) {
        if (fail) throw Error('quota');
        data.set(name, value);
      },
    },
    newId: () => characterId(id++),
    newWorld: makeWorld,
    allowPathTesting: true,
  });
  return {
    store,
    data,
    bytes,
    block: (value: boolean) => {
      fail = value;
    },
  };
}

test('migrates each real bag once, excludes legacy test copies, and keeps worn gear and kit choices personal', async () => {
  const { store, data, bytes, block } = fixture();
  const initial = store.read().roster!;
  expect(initial.slots).toHaveLength(2);
  expect(initial.vault).toEqual({
    gold: '9007199254741000',
    inventory: { [sword]: 1 },
    consumables: { [potion]: 4 },
    materials: { 'weapon:1': 5 },
    ownedKitTiers: [1, 2],
  });
  expect(initial.slots.map((s) => s.shared.equippedKitTier)).toEqual([1, 2]);
  expect(initial.slots[1]!.shared.equipment.weapon).toBe(sword);
  const create = { type: 'createCharacter', character: makeCheckpoint().character } as const;
  block(true);
  expect((await store.transact(create)).kind).toBe('write-failed');
  expect(data.has(key)).toBe(false);
  block(false);
  expect((await store.transact(create)).kind).toBe('saved');
  expect(data.get(old)).toBe(bytes);
  const stored = JSON.parse(data.get(key)!);
  expect(stored.slots[0].shared).not.toHaveProperty('inventory');
  expect(stored.slots[0].shared).not.toHaveProperty('gold');
  expect(store.read().roster!.vault).toEqual({ ...initial.vault, consumables: { [potion]: 6 } });
  expect(store.read().roster!.slots.every((s) => s.shared.gold === initial.vault.gold)).toBe(true);
});

test('equipping consumes the only spare copy and invalidates stale writes by another hero', async () => {
  const { store } = fixture();
  const equip = { type: 'equip', expectedRevision: 1, loadout: { weapon: sword, armor: null } } as const;
  expect((await store.transact({ ...equip, id: characterId(1) })).kind).toBe('saved');
  expect(store.read().roster!.slots[1]!.shared.inventory[sword]).toBeUndefined();
  expect((await store.transact({ ...equip, id: characterId(2) })).kind).toBe('stale');
  expect((await store.transact({ type: 'delete', id: characterId(1), expectedRevision: 2 })).kind).toBe(
    'saved',
  );
  expect(store.read().roster!.vault.inventory[sword]).toBe(1);
  expect((await store.transact({ type: 'delete', id: characterId(2), expectedRevision: 3 })).kind).toBe(
    'saved',
  );
  const empty = store.read().roster!;
  expect(empty.slots).toHaveLength(0);
  expect(empty.vault.inventory[sword]).toBe(2);
  expect(
    (await store.transact({ type: 'createCharacter', character: makeCheckpoint().character })).kind,
  ).toBe('saved');
  expect(store.read().roster!.slots[0]!.shared.inventory[sword]).toBe(2);
});

test('console copies have private equipment, loot and supplies through reload and deletion', async () => {
  const { store } = fixture();
  const before = store.read().roster!;
  const result = await store.transact({
    type: 'createTestCharacter',
    id: characterId(1),
    expectedRevision: 1,
    level: 10,
    wave: 16,
    supplies: 'epic',
  });
  expect(result.kind).toBe('saved');
  const copy = store.read().roster!.slots[2]!;
  expect(copy.playtest).toBe(true);
  expect(copy.shared.consumables).not.toEqual(before.vault.consumables);
  expect(
    (
      await store.transact({
        type: 'equip',
        id: copy.id,
        expectedRevision: 1,
        loadout: { weapon: sword, armor: null },
      })
    ).kind,
  ).toBe('saved');
  expect(store.read().roster!.vault).toEqual(before.vault);
  expect((await store.transact({ type: 'delete', id: copy.id, expectedRevision: 2 })).kind).toBe('saved');
  expect(store.read().roster).toEqual(before);
});

test('invalid or overflowing vault counts never overwrite legacy possessions', () => {
  const { store, data } = fixture();
  const input = legacy();
  input.slots[0]!.shared.inventory[sword] = Number.MAX_SAFE_INTEGER;
  input.slots[1]!.shared.inventory[sword] = 1;
  data.set(old, JSON.stringify(input));
  expect(store.read().status).toBe('invalid');
  expect(data.has(key)).toBe(false);
  const invalid = emptyRoster();
  invalid.vault.consumables[potion] = -1;
  expect(parseRoster(JSON.stringify(invalid))).toBeNull();
});
