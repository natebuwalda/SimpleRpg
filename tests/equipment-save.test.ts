import { expect, test } from 'vitest';
import type { Loadout } from '../src/game/equipment';
import { awardXp } from '../src/game/progression';
import { createRosterStore } from '../src/game/roster-store';
import { parseCheckpoint } from '../src/game/save';
import { transition } from '../src/game/session';
import { makeCheckpoint, toLegacyCheckpoint } from './fixtures';

const key = 'game.save.v15';
const oldKey = 'game.save.v13';
const first = '00000000-0000-4000-8000-000000000001';
const second = '00000000-0000-4000-8000-000000000002';
const empty: Loadout = { weapon: null, armor: null };
const defensive: Loadout = { weapon: 't3-weapon-2', armor: 't3-armor-2' };

function open(values: Map<string, string>) {
  let blocked = false;
  const storage = {
    getItem: (name: string) => values.get(name) ?? null,
    setItem(name: string, raw: string) {
      if (blocked) throw Error('quota');
      values.set(name, raw);
    },
  };
  const store = createRosterStore(storage, { request: async (_name, run) => run() }, key, { newWaveRandom: () => 0 });
  return { store, block: (value: boolean) => { blocked = value; } };
}

test('v13 upgrades from each slot’s saved wave with empty loadouts and preserved character data', async () => {
  const slots = [8, 3].map((wave, index) => {
    const checkpoint = makeCheckpoint();
    checkpoint.progression = awardXp({ ...checkpoint.progression, curve: index ? 'linear-v1' : 'flat-v1' }, 15);
    checkpoint.progression.investments.skills.combat = 1;
    const { character, progression, world, initialEncounters } = checkpoint;
    return { id: index ? second : first, status: index ? 'active' : 'defeated', revision: index + 2, checkpoint: {
      version: 14 as const, equipment: { ...empty, unlockedTier: (index ? 1 : 3) as 1 | 3 }, character: { ...character, classId: index ? 'cleric' as const : 'rogue' as const }, progression,
      world, initialEncounters, wave, waveRules: 'legacy-slime' as const, hp: 2, currentResources: 2, position: { x: 4, y: 3 }, completedEncounterIds: ['slime-1' as const],
    } };
  });
  const raw = JSON.stringify({ version: 13, slots: slots.map(slot => ({ ...slot, checkpoint: toLegacyCheckpoint(slot.checkpoint, 12) })) });
  const values = new Map([[oldKey, raw]]);
  const { store } = open(values);
  expect(store.read()).toMatchObject({ status: 'ready', legacy: 13 });
  expect((await store.transact({ type: 'upgrade' })).kind).toBe('saved');
  expect(store.read().roster).toEqual({ version: 15, slots });
  expect(values.get(oldKey)).toBe(raw);
});

test('modern saves validate the current wave, equipped slot, and unlocked tier', () => {
  const checkpoint = { ...makeCheckpoint(), version: 14 };
  for (const equipment of [undefined, null, [], { ...empty, unlockedTier: 4 },
    { ...empty, unlockedTier: 1, armor: 't1-weapon-2' }, { ...empty, unlockedTier: 1, weapon: 'bogus' },
    { ...empty, unlockedTier: 1, weapon: 't2-weapon-2' }, { unlockedTier: 1, armor: null }]) {
    expect(parseCheckpoint(JSON.stringify({ ...checkpoint, equipment }))).toBeNull();
  }
  expect(parseCheckpoint(JSON.stringify({ ...checkpoint, wave: 4, equipment: { ...empty, unlockedTier: 1 } }))).toBeNull();
  expect(parseCheckpoint(JSON.stringify({ ...checkpoint, equipment: { ...defensive, unlockedTier: 3 } })))
    .toMatchObject({ equipment: { ...defensive, unlockedTier: 3 } });
});

test('Find and equip commit under the same lock, and a failed or stale write preserves the checkpoint', async () => {
  const slots = [3, 7].map((wave, index) => {
    const checkpoint = makeCheckpoint();
    return { id: index ? second : first, revision: 1, status: 'active', checkpoint: {
      ...checkpoint, wave, waveRules: 'legacy-slime' as const, completedEncounterIds: checkpoint.world.encounters.map(slime => slime.id),
      equipment: { ...empty, unlockedTier: index ? 2 : 1 },
    } };
  });
  const initial = JSON.stringify({ version: 15, slots });
  const values = new Map([[key, initial]]);
  const { store, block } = open(values);
  const tierTwo: Loadout = { weapon: 't2-weapon-1', armor: 't2-armor-1' };
  expect((await store.transact({ type: 'equip', id: first, expectedRevision: 1, loadout: tierTwo })).kind).toBe('invalid');
  expect((await store.transact({ type: 'equip', id: second, expectedRevision: 1, loadout: defensive })).kind).toBe('invalid');
  block(true);
  expect((await store.transact({ type: 'findMoreMonsters', id: first, expectedRevision: 1 })).kind).toBe('write-failed');
  expect(values.get(key)).toBe(initial);
  block(false);
  for (const [id, wave, unlockedTier, pairs] of [
    [first, 4, 2, [tierTwo, { weapon: 't2-weapon-2', armor: 't2-armor-2' }]],
    [second, 8, 3, [defensive, { weapon: 't3-weapon-1', armor: 't3-armor-1' }]],
  ] as const) {
    expect(await store.transact({ type: 'findMoreMonsters', id, expectedRevision: 1 })).toMatchObject({ kind: 'saved', slot: {
      revision: 2, checkpoint: { wave: wave, completedEncounterIds: [], equipment: { ...empty, unlockedTier } },
    } });
    const before = values.get(key);
    block(true);
    expect((await store.transact({ type: 'equip', id, expectedRevision: 2, loadout: pairs[0] })).kind).toBe('write-failed');
    expect(values.get(key)).toBe(before);
    block(false);
    expect((await store.transact({ type: 'equip', id, expectedRevision: 2, loadout: pairs[0] })).kind).toBe('saved');
    expect((await store.transact({ type: 'equip', id, expectedRevision: 2, loadout: pairs[1] })).kind).toBe('stale');
    expect((await store.transact({ type: 'equip', id, expectedRevision: 3, loadout: pairs[1] })).kind).toBe('saved');
    expect((await store.transact({ type: 'equip', id, expectedRevision: 4, loadout: empty })).kind).toBe('saved');
    if (id === first) expect(store.read().roster?.slots[1]).toEqual(slots[1]);
  }
});

test('equipped stats reach combat and autosave cannot replace gear or tier on victory', async () => {
  const checkpoint = { ...makeCheckpoint(), position: { x: 14, y: 15 }, equipment: { ...defensive, unlockedTier: 3 as const } };
  const values = new Map([[key, JSON.stringify({ version: 15, slots: [{ id: first, revision: 1, status: 'active', checkpoint }] })]]);
  const { store } = open(values);
  const battle = transition({ kind: 'exploring', checkpoint }, { type: 'move', direction: 'right' }, () => 0);
  expect(battle).toMatchObject({ kind: 'battle', battle: { heroPools: { attack: 5, defense: 9 } } });
  let die = 0;
  const victory = transition(battle, { type: 'melee' }, () => die++ < 5 ? .8 : 0);
  if (victory.kind !== 'victory') throw Error('Expected a victory');
  const update = { type: 'update', id: first, expectedRevision: 1, status: 'active', checkpoint: victory.checkpoint } as const;
  expect((await store.transact({ ...update, checkpoint: { ...victory.checkpoint, equipment: { ...empty, unlockedTier: 3 } } })).kind).toBe('invalid');
  expect((await store.transact({ ...update, checkpoint: { ...victory.checkpoint, equipment: { ...empty, unlockedTier: 2 } } })).kind).toBe('invalid');
  expect((await store.transact(update)).kind).toBe('saved');
  expect(await store.transact({ type: 'restart', id: first, expectedRevision: 2 })).toMatchObject({ kind: 'saved', slot: {
    checkpoint: { equipment: checkpoint.equipment, wave: 1, progression: { xp: 1 } },
  } });
});
