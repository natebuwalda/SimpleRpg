import { expect, test } from 'vitest';
import { BIOME_IDS } from '../src/game/biomes';
import { getBossRoomState } from '../src/game/boss-room';
import { findMoreMonsters, restartCheckpoint } from '../src/game/world';
import { loadRoster, parseCheckpoint } from '../src/game/save';
import { createRosterStore } from '../src/game/roster-store';
import { applyVictoryLoot, rollBossVictoryLoot } from '../src/game/loot';
import { awardXp } from '../src/game/progression';
import { makeCheckpoint } from './fixtures';
import { monsterThreat } from '../src/game/monster-rarity';
import type { Checkpoint } from '../src/game/types';

const rosterKey = 'game.save.v26';
const id = '00000000-0000-4000-8000-000000000001';
const order = [...BIOME_IDS.filter(biome => biome !== 'forest'), 'forest' as const];
function capstone() {
  const base = makeCheckpoint();
  return findMoreMonsters({ ...base, wave: 6, biomeRotation: { order, index: 7, blockStartWave: 5 },
    completedEncounterIds: base.world.encounters.map(entry => entry.id) }, () => 0);
}
function historic(checkpoint: Checkpoint) {
  const { bossRoom, ...world } = checkpoint.world;
  return { ...checkpoint, version: 23, world: { ...world, version: 5 }, initialWorld: { ...checkpoint.initialWorld, version: 5 } };
}
function storeWith(checkpoint: Checkpoint) {
  let raw = JSON.stringify({ version: 26, slots: [{ id, revision: 1, status: 'active', checkpoint }] });
  let failing = false;
  let queue = Promise.resolve();
  const store = createRosterStore({ getItem: () => raw, setItem(_key, value) {
    if (failing) throw Error('quota');
    raw = value;
  } }, { request<T>(_key: string, run: () => T | Promise<T>) {
    const next = queue.then(run);
    queue = next.then(() => undefined);
    return next;
  } }, rosterKey);
  return { store, snapshot: () => raw, block: (value: boolean) => { failing = value; } };
}

test('a v25 Forest capstone keeps its existing map and pending respec flag', () => {
  const checkpoint = historic(capstone());
  const raw = JSON.stringify({ version: 25, slots: [{ id, revision: 1, status: 'active', checkpoint },
    { id: id.replace(/1$/, '2'), revision: 3, status: 'defeated', needsSkillRespec: true, checkpoint }] });
  const storage = { getItem: (name: string) => name === 'game.save.v25' ? raw : null };
  const loaded = loadRoster(storage, rosterKey);
  expect(loaded).toMatchObject({ status: 'ready', source: 25 });
  const [active, pending] = loaded.roster!.slots;
  expect(active.needsSkillRespec).toBeUndefined();
  expect(pending.needsSkillRespec).toBe(true);
  expect(active.checkpoint.world.bossRoom).toBeUndefined();
  expect(active.checkpoint.world.encounters).toEqual(checkpoint.world.encounters);
  expect(storage.getItem('game.save.v25')).toBe(raw);
});

test('boss room progress forbids early entry or a forged boss and survives parsing', () => {
  const checkpoint = capstone();
  const room = checkpoint.world.bossRoom!;
  expect(parseCheckpoint(JSON.stringify(checkpoint))).toEqual(checkpoint);
  for (const invalid of [
    { ...checkpoint, completedEncounterIds: ['boss'] },
    { ...checkpoint, position: room.entrance },
    { ...checkpoint, position: room.bossPosition },
    { ...checkpoint, world: { ...checkpoint.world, bossRoom: { ...room, bossId: 'cave-bear' } } },
    { ...checkpoint, world: { ...checkpoint.world, bossRoom: { ...room, entrance: checkpoint.world.spawn } } },
    { ...checkpoint, world: { ...checkpoint.world, bossRoom: { ...room, footprint: room.footprint.slice(1) } } },
  ]) expect(parseCheckpoint(JSON.stringify(invalid))).toBeNull();
  const open = { ...checkpoint, completedEncounterIds: checkpoint.world.encounters.map(entry => entry.id) };
  expect(parseCheckpoint(JSON.stringify({ ...open, position: room.entrance }))).not.toBeNull();
  expect(parseCheckpoint(JSON.stringify({ ...open, position: room.bossPosition }))).toBeNull();
  expect(restartCheckpoint(open).world.bossRoom).toBeUndefined();
});

test('last ordinary victory and its unlock survive a retry, then an Epic boss award commits once', async () => {
  const checkpoint = capstone();
  const missing = checkpoint.world.encounters.find(entry => entry.rarity === 'common') ?? checkpoint.world.encounters[0];
  const before = { ...checkpoint, completedEncounterIds: checkpoint.world.encounters.filter(entry => entry.id !== missing.id).map(entry => entry.id) };
  const { store, snapshot, block } = storeWith(before);
  const plain = { gold: 1, gear: 'weapon:melee:prowess:2:rare:aid' } as const;
  const xp = monsterThreat(missing);
  const ordinary: Checkpoint = { ...applyVictoryLoot(before, plain), progression: awardXp(before.progression, xp),
    completedEncounterIds: [...before.completedEncounterIds, missing.id] };
  const update = { type: 'update', id, expectedRevision: 1, status: 'active', checkpoint: ordinary, awards: [{ encounterId: missing.id, loot: plain }] } as const;
  const initial = snapshot();
  block(true);
  expect((await store.transact(update)).kind).toBe('write-failed');
  expect(snapshot()).toBe(initial);
  expect(getBossRoomState(store.read().roster!.slots[0].checkpoint)).toBe('sealed');
  block(false);
  expect((await store.transact(update)).kind).toBe('saved');
  expect(getBossRoomState(store.read().roster!.slots[0].checkpoint)).toBe('open');

  const loot = rollBossVictoryLoot(7, 11, () => .999);
  expect(loot).toEqual({ gold: 77, gear: expect.stringContaining(':epic:') });
  const after: Checkpoint = { ...applyVictoryLoot(ordinary, loot), progression: awardXp(ordinary.progression, 11),
    completedEncounterIds: [...ordinary.completedEncounterIds, 'boss'] };
  const boss = { ...update, expectedRevision: 2, checkpoint: after, awards: [{ encounterId: 'boss', loot }] } as const;
  expect((await store.transact({ ...boss, awards: [{ encounterId: 'boss', loot: { ...loot, gear: plain.gear } }] })).kind).toBe('invalid');
  const open = snapshot();
  block(true);
  expect((await store.transact(boss)).kind).toBe('write-failed');
  expect(snapshot()).toBe(open);
  block(false);
  expect((await Promise.all([store.transact(boss), store.transact(boss)])).map(entry => entry.kind)).toEqual(['saved','stale']);
  expect(getBossRoomState(store.read().roster!.slots[0].checkpoint)).toBe('defeated');
  expect(store.read().roster!.slots[0].checkpoint.inventory[loot.gear!]).toBe(1);
});
