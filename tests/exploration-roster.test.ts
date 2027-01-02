import { localRoster } from './local-roster';
import { Progression } from '../src/game/progression';
import { expect, test } from 'vitest';
import { makeCheckpoint, makeWorld } from './fixtures';

const key = 'test.save.v30';
const oldKey = 'test.save.v26';
const id = '00000000-0000-4000-8000-000000000001';
const locks = { request: async <T>(_key: string, work: () => T | Promise<T>) => work() };

function fixture(values = new Map<string, string>()) {
  const storage = {
    getItem: (name: string) => values.get(name) ?? null,
    setItem: (name: string, value: string) => {
      values.set(name, value);
    },
  };
  const store = localRoster({
    storage,
    locks,
    key,
    newId: () => id,
    newWorld: () => makeWorld(),
    newAdventureRandom: () => 0,
  });
  return { store, values };
}

test('migrates v26 to a shared character without changing the saved Adventure or old bytes', async () => {
  const checkpoint = makeCheckpoint();
  checkpoint.hp = 3;
  checkpoint.position = { x: 4, y: 3 };
  checkpoint.gold = '17';
  checkpoint.inventory = { 'armor:resistance:1': 2 };
  checkpoint.progression = new Progression(new Progression(checkpoint.progression).awardXp(999)).spendPoint({
    group: 'skills',
    key: 'evasion',
  });
  const { navigation: _baseNavigation, ...base } = checkpoint.character.skills as Record<string, number>;
  const { navigation: _investedNavigation, ...investments } = checkpoint.progression.investments
    .skills as Record<string, number>;
  const old = {
    ...checkpoint,
    character: { ...checkpoint.character, skills: base },
    progression: {
      ...checkpoint.progression,
      investments: { ...checkpoint.progression.investments, skills: investments },
    },
  };
  const bytes = JSON.stringify({
    version: 26,
    slots: [{ id, revision: 4, status: 'active', checkpoint: old }],
  });
  const { store, values } = fixture(new Map([[oldKey, bytes]]));
  expect(store.read().source).toBe(26);
  const result = await store.transact({
    type: 'update',
    id,
    expectedRevision: 4,
    status: 'active',
    checkpoint,
    awards: [],
  });
  expect(result.kind).toBe('saved');
  const saved = JSON.parse(values.get(key)!);
  expect(saved.version).toBe(30);
  expect(saved.vault).toMatchObject({ gold: '17', inventory: checkpoint.inventory, ownedKitTiers: [1] });
  expect(saved.slots[0]).toMatchObject({
    id,
    revision: 5,
    expedition: null,
    shared: {
      character: { skills: { ...base, navigation: 0 } },
      progression: { investments: { skills: { ...investments, navigation: 0 } } },
      equippedKitTier: 1,
    },
    adventure: { status: 'active', checkpoint: { hp: 3, position: { x: 4, y: 3 } } },
  });
  expect(saved.slots[0].adventure.checkpoint).not.toHaveProperty('character');
  expect(values.get(oldKey)).toBe(bytes);
});

test('a new character can exist without Adventure and acquire its first checkpoint later', async () => {
  const { store, values } = fixture();
  const character = makeCheckpoint().character;
  expect((await store.transact({ type: 'createCharacter', character })).kind).toBe('saved');
  const saved = JSON.parse(values.get(key)!);
  expect(saved.slots[0]).toMatchObject({
    id,
    adventure: null,
    expedition: null,
    shared: { equippedKitTier: 1 },
  });
  expect(saved.vault).toMatchObject({ ownedKitTiers: [1], gold: '0' });
  saved.vault.gold = '42';
  saved.vault.consumables = {};
  saved.slots[0].shared.equipment.armor = 'armor:resistance:4';
  values.set(key, JSON.stringify(saved));
  expect((await store.transact({ type: 'newAdventure', id, expectedRevision: 1 })).kind).toBe('saved');
  expect(JSON.parse(values.get(key)!).slots[0]).toMatchObject({
    adventure: { status: 'active', checkpoint: { wave: 1, hp: 15 } },
    shared: { equipment: { armor: 'armor:resistance:4' } },
  });
  expect(JSON.parse(values.get(key)!).vault).toMatchObject({ gold: '42', consumables: {} });
  expect((await store.transact({ type: 'newAdventure', id, expectedRevision: 2 })).kind).toBe('invalid');
});
