import { RosterStore } from '../src/game/roster-store';
import { adventureSnapshot } from './fixtures';
import { currentRosterFixture } from './fixtures';
import { projectAdventure } from '../src/game/roster';
import { expect, test } from 'vitest';
import { parseCheckpoint } from '../src/game/save';
import { starterGear } from '../src/game/gear';
import { createCheckpoint } from '../src/game/world';
import { makeWorld } from './fixtures';

const id = '00000000-0000-4000-8000-000000000001';
const key = 'game.save.v29';

test('current saves validate gear slots, quantities, canonical gold and equipped maxima', () => {
  const checkpoint = createCheckpoint(makeWorld());
  for (const invalid of [
    { equipment: { ...checkpoint.equipment, weapon: 'armor:cunning:2' } },
    { equipment: { armor: null } },
    { inventory: { 'weapon:melee:resistance:2': 0 } },
    { inventory: { 'weapon:melee:resistance:2': 1.5 } },
    { inventory: { 'weapon:melee:resistance:02': 1 } },
    { gold: '01' },
    { gold: 2 },
    { gold: '-1' },
    { hp: 10 },
  ])
    expect(parseCheckpoint(JSON.stringify({ ...checkpoint, ...invalid }))).toBeNull();
  expect(
    parseCheckpoint(
      JSON.stringify({
        ...checkpoint,
        gold: '9007199254740993',
        inventory: { 'weapon:melee:resistance:4': 2 },
      }),
    ),
  ).toMatchObject({ gold: '9007199254740993', inventory: { 'weapon:melee:resistance:4': 2 } });
});

test('gear changes conserve the bag and clamp health and Resources without refilling', async () => {
  const base = createCheckpoint(makeWorld()).character;
  const checkpoint = {
    ...createCheckpoint(makeWorld(), { ...base, classId: 'cleric' }),
    currentResources: 8,
    gold: '10',
  };
  let raw = JSON.stringify(
    currentRosterFixture({ version: 26, slots: [{ id, revision: 1, status: 'active', checkpoint }] }),
  );
  let blocked = true;
  const store = new RosterStore({
    storage: {
      getItem: () => raw,
      setItem: (_key, value) => {
        if (blocked) throw Error('Quota');
        raw = value;
      },
    },
    locks: { request: async (_name, run) => run() },
    key,
  });
  const remove = { type: 'equip', id, expectedRevision: 1, loadout: { weapon: null, armor: null } } as const;
  expect((await store.transact(remove)).kind).toBe('write-failed');
  expect(projectAdventure(store.read().roster!.slots[0])!).toEqual(checkpoint);
  blocked = false;
  expect(adventureSnapshot(await store.transact(remove))).toMatchObject({
    kind: 'saved',
    slot: {
      checkpoint: {
        hp: 5,
        currentResources: 5,
        gold: '10',
        inventory: { 'weapon:melee:cunning-resistance:1': 1, 'armor:cunning-resistance:1': 1 },
      },
    },
  });
  expect(
    (
      await store.transact({
        ...remove,
        expectedRevision: 2,
        loadout: { weapon: 'weapon:melee:cunning:3', armor: null },
      })
    ).kind,
  ).toBe('invalid');
  expect(
    adventureSnapshot(
      await store.transact({ ...remove, expectedRevision: 2, loadout: starterGear('cleric') }),
    ),
  ).toMatchObject({
    kind: 'saved',
    slot: { checkpoint: { hp: 5, currentResources: 5, gold: '10', inventory: {} } },
  });
});
